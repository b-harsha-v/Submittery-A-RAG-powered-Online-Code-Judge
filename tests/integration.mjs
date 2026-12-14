import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import WebSocket from "ws";
import * as Y from "yjs";
const base = "http://127.0.0.1:5188";
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", timeout: 65000 }).trim();
const compose = (...a) => docker("compose", "-p", "submittery8test", ...a);
const sleep = (n) => new Promise((r) => setTimeout(r, n));
async function until(fn, timeout = 70000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const v = await fn();
    if (v) return v;
    await sleep(500);
  }
  throw Error("timeout " + fn.toString());
}
function client() {
  let cookie = "";
  const call = async (
    path,
    body,
    method = body ? "POST" : "GET",
    status = 200,
  ) => {
    const r = await fetch(base + "/api/" + path, {
      method,
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const raw = await r.text();
    assert.equal(
      r.status,
      status,
      path + " " + r.status + " " + (r.ok ? "" : raw.slice(0, 100)),
    );
    return JSON.parse(raw);
  };
  call.cookie = () => cookie;
  return call;
}
const a = client(),
  b = client(),
  admin = client(),
  name = "user" + randomUUID().slice(0, 7);
const credentials = (username) => ({
  username,
  email: username + "@example.org",
  password: "ex4mple-password",
});
await a("signup", credentials(name));
await b("signup", credentials(name + "b"));
await admin("login", {
  email: "admin",
  password: readFileSync(".local/test/admin-password", "utf8"),
});
const all = await a("problems");
assert.equal(all.length, 45);
const pid = all[0].id;
const p = await admin("problems/" + pid);
assert.equal(p.test_cases.length, 4);
assert.equal((await a("problems/" + pid)).test_cases.length, 2);
await b("admin/" + pid, undefined, "DELETE", 403);
const q = await admin("admin", { ...p, slug: "tmp-" + name });
await admin("admin/" + q.id, { ...q, title: "Edited" }, "PUT");
await admin("admin/" + q.id, undefined, "DELETE");
const m = await a("comments/" + pid, { content: "Hi" });
await b("comments/" + pid, { parent: m.id, content: "Reply" });
assert.ok((await a("comments/" + pid)).some((x) => x.parent === m.id));
console.log("Auth, admin, hidden cases, discussion passed");
const submit = (code) => a("submit/" + pid, { code });
const final = (job) =>
  until(async () => {
    const r = (await a("history")).find((s) => s.id === job.id);
    return r?.lifecycle === "completed" && r;
  }, 150000);
if (process.argv.includes("--recovery")) {
  const cache = "submittery8test-cache-1";
  let j;
  docker("stop", cache);
  try {
    j = await submit("print(0)");
  } finally {
    docker("start", cache);
  }
  assert.equal((await final(j)).verdict, "wrong_answer");
  console.log("Redis outage recovered");
  const crash = await submit("import time;time.sleep(0.7);print(0)");
  await until(
    async () =>
      (await a("history")).find((r) => r.id === crash.id)?.lifecycle ===
      "running",
  );
  const workers = compose("ps", "-q", "worker").split(/\s+/);
  for (const w of workers) docker("kill", w);
  for (const w of workers) docker("start", w);
  await final(crash);
  const sql = "select attempt from outbox where id='" + crash.id + "'";
  const attempts = () =>
    +compose(
      "exec",
      "-T",
      "db",
      "psql",
      "-U",
      "submittery",
      "-d",
      "submittery8",
      "-Atc",
      sql,
    );
  const n = attempts();
  assert.ok(n >= 2);
  compose(
    "exec",
    "-T",
    "cache",
    "redis-cli",
    "XADD",
    "judge",
    "*",
    "job",
    crash.id,
  );
  await sleep(4000);
  assert.equal(attempts(), n);
  console.log("Worker crash and redelivery passed");
} else if (!process.argv.includes("--rooms")) {
  for (const language of ["cpp", "java"]) {
    for (const path of ["run", "submit", "rooms"])
      await a(path + "/" + pid, { language, code: "print(42)" }, "POST", 422);
  }
  for (const [language, code, status] of [
    ["python", "print(42)", "accepted"],
    ["python", "while True:pass", "time_limit_exceeded"],
    ["python", "if :", "compilation_error"],
    ["python", "1/0", "runtime_error"],
    ["python", "x=bytearray(400000000)", "memory_limit_exceeded"],
  ]) {
    const r = await a("run/" + pid, { language, code, input: "" });
    console.log(language, r.status);
    assert.equal(r.status, status, JSON.stringify(r).slice(0, 400));
    if (status === "accepted") assert.equal(r.results[0].stdout.trim(), "42");
  }
  const bad = await final(await submit("print(0)"));
  assert.equal(bad.verdict, "wrong_answer");
  const d = await a("debug/" + bad.id, {});
  const report = await until(async () => (await a("debug/" + d.id)).report);
  assert.ok(report.found && report.matched && report.hints.length === 3);
  assert.ok(!p.test_cases.some((t) => t.input === report.input));
  await b("debug/" + d.id, undefined, "GET", 404);
  console.log("Diagnostic verified", report.attempts, report.matched);
}
const { room } = await a("rooms/" + pid, { code: "base" });
await b("rooms/" + room);
await b("rooms/" + room + "/manage", { action: "close" }, "POST", 403);
const clients = [];
async function peer(c, doc = new Y.Doc()) {
  const w = new WebSocket(base.replace("http", "ws") + "/" + room, {
    headers: { Cookie: c.cookie(), Origin: base },
  });
  clients.push(w);
  w.on("error", (e) => console.warn(e.message));
  const send = (k, data) => w.send(Buffer.concat([Buffer.from([k]), data]));
  w.on("open", () => send(0, Y.encodeStateVector(doc)));
  w.on("message", (data, bin) => {
    if (!bin) {
      Object.assign(w, JSON.parse(data));
      return;
    }
    if (data[0] === 1) Y.applyUpdate(doc, data.subarray(1));
    if (data[0] === 0 && w.role !== "viewer")
      send(1, Y.encodeStateAsUpdate(doc, data.subarray(1)));
  });
  await until(() => w.instance && doc.getText("code").length);
  return { w, doc, send, text: doc.getText("code") };
}
try {
  const x = await peer(a);
  let y = await peer(b);
  for (let n = 0; n < 10 && x.w.instance === y.w.instance; n++) {
    y.w.close();
    y = await peer(b);
  }
  assert.notEqual(x.w.instance, y.w.instance);
  const vx = Y.encodeStateVector(x.doc),
    vy = Y.encodeStateVector(y.doc);
  x.text.insert(0, "L");
  y.text.insert(4, "R");
  x.send(1, Y.encodeStateAsUpdate(x.doc, vx));
  y.send(1, Y.encodeStateAsUpdate(y.doc, vy));
  await until(
    () => x.text.toString() === "LbaseR" && y.text.toString() === "LbaseR",
  );
  const updates = [];
  x.doc.on("update", (d) => updates.push(d));
  x.text.insert(0, "1");
  x.text.insert(0, "2");
  for (const u of [updates[1], updates[0], updates[1]]) x.send(1, u);
  await until(() => y.text.toString() === "21LbaseR");
  console.log(
    "Cross-instance simultaneous and reordered duplicate edits passed",
  );
  y.w.close();
  y.text.insert(0, "offline");
  y = await peer(b, y.doc);
  await until(() => x.text.toString().startsWith("offline"));
  await a("rooms/" + room + "/manage", { action: "save" });
  await a("rooms/" + room + "/manage", {
    action: "role",
    role: "viewer",
    username: name + "b",
  });
  const viewer = await peer(b);
  assert.equal(viewer.w.role, "viewer");
  viewer.text.insert(0, "forbidden");
  viewer.send(1, Y.encodeStateAsUpdate(viewer.doc));
  await until(() => viewer.w.readyState === 3);
  const saved = await a("rooms/" + room + "/versions");
  assert.equal(saved[0].code, "offline21LbaseR");
  if (process.argv.includes("--recovery") || process.argv.includes("--rooms")) {
    compose("restart", "realtime");
    await until(async () => {
      try {
        return (
          await fetch(base + "/api/rooms/" + room, {
            headers: { Cookie: a.cookie() },
          })
        ).ok;
      } catch {
        return false;
      }
    });
    await sleep(2000);
  }
  const fresh = await peer(a);
  assert.equal(fresh.text.toString(), "offline21LbaseR");
  await a("rooms/" + room + "/manage", { action: "close" });
  console.log("Offline sync, viewer enforcement, persistence passed");
} finally {
  clients.forEach((w) => w.terminate());
}
