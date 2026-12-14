import express from "express";
import pg from "pg";
import fs from "node:fs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { createClient } from "redis";
import { WebSocketServer } from "ws";
import * as Y from "yjs";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL }),
  app = express(),
  key = fs.readFileSync("verification/public.pem");
const pub = process.env.REDIS_URL
    ? createClient({
        url: process.env.REDIS_URL,
        disableOfflineQueue: true,
      })
    : null,
  sub = pub?.duplicate();
for (const c of [pub, sub].filter(Boolean)) {
  c.on("error", (e) => console.warn(e.message));
  c.connect().catch(console.error);
}
const id = () => randomBytes(12).toString("hex");
const query = async (sql, args, c = pool) => (await c.query(sql, args)).rows;
const one = async (...args) => (await query(...args))[0];
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
async function transaction(fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const v = await fn(c);
    await c.query("COMMIT");
    return v;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function user(r) {
  let d;
  try {
    d = jwt.verify(
      r.headers.cookie?.match(/(?:^|; )submittery8=([^;]+)/)?.[1],
      key,
      { algorithms: ["RS256"], issuer: "submittery8", audience: "web" },
    );
  } catch {
    fail(401, "Sign in to continue");
  }
  if (!d.exp) fail(401, "Missing expiry");
  const u = await one("SELECT id,username,role FROM users WHERE id=$1", [
    d.sub,
  ]);
  if (!u) fail(401, "Unknown user");
  return { ...u, exp: d.exp };
}
app.get("/health", async (r, res) => res.json(await one("SELECT true as ok")));
app.use(express.json({ limit: "400kb" }), async (r, res, next) => {
  r.user = await user(r);
  next();
});
async function problem(r) {
  if (
    !(await one("SELECT id FROM problems WHERE id=$1 AND (is_public OR $2)", [
      r.params.pid,
      r.user.role === "admin",
    ]))
  )
    fail(404, "Problem unavailable");
  return r.params.pid;
}
app.get("/api/comments/:pid", async (r, res) =>
  res.json(
    await query(
      'SELECT c.*,u.username AS author FROM comments c JOIN users u ON u.id=c."user" WHERE c.problem=$1 ORDER BY c."createdAt"',
      [await problem(r)],
    ),
  ),
);
app.post("/api/comments/:pid", async (r, res) => {
  const text = String(r.body.content || "").trim();
  if (!text || text.length > 4000) fail(400, "Invalid comment");
  res.json(
    await one(
      'INSERT INTO comments(id,"user",problem,content,parent) VALUES($1,$2,$3,$4,$5) RETURNING *',
      [id(), r.user.id, await problem(r), text, r.body.parent],
    ),
  );
});
const encode = (d) => Buffer.from(Y.encodeStateAsUpdate(d));
app.post("/api/rooms/:pid", async (r, res) => {
  if (r.body.language !== undefined && r.body.language !== "python")
    fail(422, "Only Python is enabled");
  const pid = await problem(r),
    room = id(),
    doc = new Y.Doc();
  if (!(await one("SELECT id FROM problems WHERE id=$1 AND is_public", [pid])))
    fail(403, "Private problem");
  if (typeof r.body.code !== "string" || r.body.code.length > 64000)
    fail(400, "Invalid source");
  doc.getText("code").insert(0, r.body.code);
  await transaction(async (c) => {
    await c.query(
      "INSERT INTO rooms(id,host,problem,snapshot,language) VALUES($1,$2,$3,$4,$5)",
      [room, r.user.id, pid, encode(doc), "python"],
    );
    await c.query("INSERT INTO members VALUES($1,$2,'host')", [
      room,
      r.user.id,
    ]);
    await c.query("INSERT INTO versions(room,snapshot) VALUES($1,$2)", [
      room,
      encode(doc),
    ]);
  });
  res.json({ room });
});
async function access(room, uid, c = pool, lock = false) {
  const r = await one(
    "SELECT r.*,m.role FROM rooms r JOIN members m ON m.room=r.id WHERE r.id=$1 AND m.uid=$2 AND NOT closed" +
      (lock ? " FOR UPDATE OF r" : ""),
    [room, uid],
    c,
  );
  if (r && r.language !== "python") fail(403, "This room�s language is paused");
  return r || fail(403, "Room closed or access denied");
}
app.get("/api/rooms/:room", async (r, res) => {
  const a = [r.params.room, r.user.id];
  await query(
    "INSERT INTO members SELECT id,$2,'editor' FROM rooms WHERE id=$1 AND NOT closed ON CONFLICT DO NOTHING",
    a,
  );
  const { role, problem, language } = await access(...a);
  res.json({ role, problem, language });
});
async function hydrate(r, c) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, r.snapshot);
  const edits = await query(
    "SELECT * FROM edits WHERE room=$1 AND seq>$2 ORDER BY seq",
    [r.id, r.checkpoint],
    c,
  );
  for (const e of edits) Y.applyUpdate(doc, e.delta);
  return { doc, edits };
}
async function checkpoint(c, r, doc, seq) {
  const snap = encode(doc);
  await c.query("INSERT INTO versions(room,snapshot) VALUES($1,$2)", [
    r.id,
    snap,
  ]);
  await c.query("UPDATE rooms SET snapshot=$1,checkpoint=$2 WHERE id=$3", [
    snap,
    seq,
    r.id,
  ]);
  await c.query("DELETE FROM edits WHERE room=$1 AND seq<=$2", [r.id, seq]);
}
app.get("/api/rooms/:room/versions", async (r, res) => {
  const room = r.params.room;
  await access(room, r.user.id);
  const rows = await query(
    "SELECT id,created,snapshot FROM versions WHERE room=$1 ORDER BY id DESC LIMIT 20",
    [room],
  );
  res.json(
    rows.map((v) => {
      const d = new Y.Doc();
      Y.applyUpdate(d, v.snapshot);
      return {
        id: v.id,
        created: v.created,
        code: d.getText("code").toString(),
      };
    }),
  );
});
app.post("/api/rooms/:room/manage", async (r, res) => {
  const room = r.params.room;
  await transaction(async (c) => {
    const state = await access(room, r.user.id, c, true);
    if (state.role !== "host") fail(403, "Host permission required");
    const { action, username, role } = r.body;
    if (action === "close")
      await c.query("UPDATE rooms SET closed=true WHERE id=$1", [room]);
    else if (action === "save") {
      const { doc, edits } = await hydrate(state, c);
      await checkpoint(c, state, doc, edits.at(-1)?.seq || state.checkpoint);
    } else if (action === "role" && ["viewer", "editor"].includes(role)) {
      const x = await c.query(
        "UPDATE members SET role=$1 WHERE room=$2 AND uid=(SELECT id FROM users WHERE username=$3) AND role!='host'",
        [role, room, username],
      );
      if (!x.rowCount) fail(400, "Unknown member");
    } else fail(400, "Invalid action");
  });
  publish({ room, refresh: true });
  res.json({ ok: true });
});
app.use((e, r, res, next) =>
  res
    .status(e.status || 400)
    .json({ error: e.status ? e.message : "Request failed" }),
);
const sockets = new WebSocketServer({ noServer: true, maxPayload: 300000 });
const send = (w, m) => {
  if (w.readyState === 1) w.send(Buffer.isBuffer(m) ? m : JSON.stringify(m));
};
const packet = (kind, data) => Buffer.concat([Buffer.from([kind]), data]);
const instance = id();
const publish = (m) => {
  deliver(m);
  pub?.publish("rooms", JSON.stringify({ ...m, instance })).catch(() => {});
};
function deliver(m) {
  for (const w of sockets.clients)
    if (w.room === m.room && w.sid !== m.sender) {
      if (m.refresh) sync(w).catch(() => w.close(4003));
      else if (m.binary) send(w, Buffer.from(m.binary, "base64"));
      else if (m.chat) send(w, { chat: m.chat, author: m.author });
    }
}
sub
  ?.subscribe("rooms", (raw) => {
    const m = JSON.parse(raw);
    if (m.instance !== instance) deliver(m);
  })
  .catch(console.error);
sub
  ?.subscribe("verdict", (uid) => {
    for (const w of sockets.clients)
      if (!w.room && w.u.id === uid) send(w, { refresh: true });
  })
  .catch(console.error);
async function sync(w) {
  if (w.u.exp * 1000 < Date.now()) return w.close(4003);
  if (!w.room) return;
  const r = await access(w.room, w.u.id);
  if (w.role && w.role !== r.role) return w.close(4005);
  w.role = r.role;
  const name = "presence:" + w.room;
  let members = [
    ...new Set(
      [...sockets.clients]
        .filter((c) => c.room === w.room)
        .map((c) => c.u.username),
    ),
  ];
  if (pub?.isReady) {
    await pub.zAdd(name, { score: Date.now(), value: w.u.username });
    await pub.zRemRangeByScore(name, 0, Date.now() - 8000);
    await pub.expire(name, 20);
    members = await pub.zRange(name, 0, -1);
  }
  send(w, { members, role: r.role, instance });
  send(w, packet(0, Y.encodeStateVector((await hydrate(r, pool)).doc)));
}
async function receive(w, data, binary) {
  if (!w.room || w.u.exp * 1000 < Date.now()) return w.close(4003);
  const r = await access(w.room, w.u.id);
  if (!binary) {
    const { chat } = JSON.parse(data);
    if (typeof chat === "string" && chat.length <= 2000)
      publish({ room: w.room, chat, author: w.u.username });
    return;
  }
  const delta = data.subarray(1);
  if (data[0] === 0) {
    const { doc } = await hydrate(r, pool);
    send(w, packet(1, Y.encodeStateAsUpdate(doc, delta)));
    return;
  }
  if (data[0] === 1) {
    if (r.role === "viewer") return w.close(4003);
    await transaction(async (c) => {
      const state = await access(w.room, w.u.id, c, true);
      if (state.role === "viewer") fail(403, "Read only");
      const { doc, edits } = await hydrate(state, c);
      let changed = false;
      doc.on("update", () => (changed = true));
      Y.applyUpdate(doc, delta);
      if (!changed && !doc.store.pendingStructs && !doc.store.pendingDs) return;
      if (doc.getText("code").length > 64000) fail(413, "Document too large");
      const { seq } = await one(
        "INSERT INTO edits(room,delta) VALUES($1,$2) RETURNING seq",
        [w.room, delta],
        c,
      );
      if (edits.length >= 49) await checkpoint(c, state, doc, seq);
    });
  } else if (data[0] !== 2 || data.length > 12000) return;
  publish({ room: w.room, binary: data.toString("base64"), sender: w.sid });
}
app
  .listen(3000, process.env.REALTIME_BIND || "0.0.0.0")
  .on("upgrade", async (r, s, h) => {
    try {
      const u = await user(r),
        room = r.url === "/events" ? null : r.url.slice(1);
      if (room) await access(room, u.id);
      sockets.handleUpgrade(r, s, h, (w) => {
        Object.assign(w, { u, room, sid: id() });
        w.on("error", () => w.terminate());
        let queue = Promise.resolve();
        w.on("message", (data, binary) => {
          queue = queue
            .then(() => receive(w, data, binary))
            .catch(() => w.close(4003));
        });
        sync(w).catch(() => w.close(4003));
      });
    } catch {
      s.destroy();
    }
  });
setInterval(() => {
  for (const w of sockets.clients) sync(w).catch(() => w.close(4003));
}, 3000);
