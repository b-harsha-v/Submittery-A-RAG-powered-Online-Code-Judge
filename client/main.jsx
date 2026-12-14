import React, {
  useState as state,
  useEffect as effect,
  useRef as ref,
} from "react";
import { createRoot } from "react-dom/client";
import {
  CodeXml,
  Sun,
  Moon,
  CheckCircle2,
  Circle,
  ChevronRight,
  Shuffle,
  Play,
  Send,
  Users,
  Search,
  Sparkles,
  ArrowLeft,
  RotateCcw,
  Copy,
  Plus,
  Trash2,
  Settings,
  LogOut,
  X,
  Pencil,
} from "lucide-react";
import Markdown from "react-markdown";
import math from "remark-math";
import katex from "rehype-katex";
import "katex/dist/katex.min.css";
import "./style.css";
import "./upgrade.css";
import Report from "./Report.jsx";
const Editor = React.lazy(() => import("./editor.jsx"));
const levels = ["easy", "medium", "hard"];
const pending = (s) => ["queued", "running"].includes(s);
const pretty = (s) => s?.replaceAll("_", " ");
const avatar = (s) =>
  s?.startsWith("https://")
    ? s
    : "https://api.dicebear.com/9.x/bottts/svg?seed=" +
      encodeURIComponent(s || "robot");
const md = (text) => (
  <Markdown remarkPlugins={[math]} rehypePlugins={[katex]}>
    {text}
  </Markdown>
);
const socket = (path) =>
  new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/" +
      path,
  );
let notice, timer;
async function api(path, body, method = body ? "POST" : "GET") {
  try {
    const r = await fetch("/api/" + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error);
    return data;
  } catch (e) {
    notice(e.message);
    throw e;
  }
}
function App() {
  const [theme, setTheme] = state(localStorage.theme || "dark"),
    [session, setSession] = state({}),
    [list, setList] = state([]),
    [runs, setRuns] = state([]),
    [page, go] = state("Practice"),
    [modal, show] = state(""),
    [p, setP] = state(null),
    [room, setRoom] = state(""),
    [msg, setMsg] = state(""),
    [edit, setEdit] = state(null);
  const u = session.user,
    admin = u?.role === "admin";
  notice = (m) => {
    setMsg(m);
    clearTimeout(timer);
    timer = setTimeout(() => setMsg(""), 4500);
  };
  const load = () => api("problems").then(setList);
  const history = () => api("history").then(setRuns);
  effect(() => {
    document.body.className = theme;
    localStorage.theme = theme;
  }, [theme]);
  effect(() => {
    api("session").then(setSession);
    load();
  }, []);
  effect(() => {
    if (!u) return;
    load();
    history();
    const invite = new URLSearchParams(location.search).get("room");
    if (invite) join(invite);
    let live = true,
      ws;
    function connect() {
      if (!live) return;
      ws = socket("events");
      ws.onopen = history;
      ws.onmessage = history;
      ws.onclose = () => setTimeout(connect, 2000);
    }
    connect();
    return () => {
      live = false;
      ws.close();
    };
  }, [u?.id]);
  effect(() => {
    if (!u || !runs.some((r) => pending(r.status))) return;
    const t = setInterval(history, 4000);
    return () => clearInterval(t);
  }, [runs]);
  effect(() => {
    if (session.user === null && location.search.includes("room="))
      show("Sign in");
  }, [session]);
  function navigate(name) {
    go(name);
    setP(null);
    setRoom("");
    show("");
    window.history.replaceState(null, "", location.pathname);
    window.scrollTo(0, 0);
  }
  async function open(id, room = "", code, language = "python") {
    const data = await api("problems/" + id);
    setP({ ...data, initial: code, language });
    setRoom(room);
    show("");
    window.scrollTo(0, 0);
    window.history.replaceState(
      null,
      "",
      room ? "?room=" + room : location.pathname,
    );
  }
  async function join(value) {
    const key = value.trim().toLowerCase();
    const { problem, language } = await api(
      "rooms/" + encodeURIComponent(key.split("room=").pop()),
    );
    open(problem, key, undefined, language);
  }
  async function host(id, code, language = "python") {
    if (!u) return show("Sign in");
    const { room } = await api("rooms/" + id, {
      language,
      code:
        code ||
        (await api("problems/" + id)).starter_code?.python ||
        "# Python\n",
    });
    open(id, room, undefined, language);
  }
  const guard = (fn) => (u ? fn() : show("Sign in"));
  async function manage(id) {
    setEdit(id ? await api("problems/" + id) : null);
    show("Problem");
  }
  return (
    <>
      <header>
        <nav>
          <button className="brand" onClick={() => navigate("Practice")}>
            <i>
              <CodeXml />
            </i>
            Submittery <small>2.0</small>
          </button>
          {["Practice", "Activity", ...(admin ? ["Admin"] : [])].map((n) => (
            <button
              key={n}
              className={!p && page === n ? "active" : ""}
              onClick={() =>
                n === "Practice" ? navigate(n) : guard(() => navigate(n))
              }
            >
              {n}
            </button>
          ))}
          <span className="grow" />
          <button
            title="Toggle theme"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <button
            className="outline pair"
            onClick={() => guard(() => show("Pair programming"))}
          >
            <Users /> Pair up
          </button>
          {u ? (
            <button onClick={() => show("Settings")}>
              <img src={avatar(u.avatar || u.username)} />
              {u.username}
              <Settings />
            </button>
          ) : (
            <button className="primary" onClick={() => show("Sign in")}>
              Sign in
            </button>
          )}
        </nav>
      </header>
      {p ? (
        <Workspace
          key={p.id + room}
          {...{
            p,
            room,
            host,
            guard,
            open,
            list,
            runs,
            setRuns,
            u,
            session,
            theme,
            back: () => navigate("Practice"),
          }}
        />
      ) : (
        <main>
          {page === "Activity" ? (
            <>
              <h1>Submission activity</h1>
              <History {...{ runs, list, open }} />
            </>
          ) : page === "Admin" ? (
            <Admin {...{ list, manage, load, open }} />
          ) : (
            <Catalog
              preview={session.judging === false}
              {...{ list, runs, open, guard }}
            />
          )}
        </main>
      )}
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show("");
          }}
        >
          <section className="dialog">
            <div className="row">
              <h2 className="grow">{modal}</h2>
              <button aria-label="Close" onClick={() => show("")}>
                <X />
              </button>
            </div>
            {modal === "Problem" ? (
              <ProblemForm {...{ edit, show, load }} />
            ) : modal === "Pair programming" ? (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    host(e.target.problem.value);
                  }}
                >
                  <label>
                    Host a room
                    <select name="problem">
                      {list.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="primary">Create room</button>
                </form>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    join(e.target.room.value);
                  }}
                >
                  <label>
                    Join a room
                    <input name="room" required placeholder="Room code" />
                  </label>
                  <button className="outline">Join room</button>
                </form>
              </>
            ) : (
              <Account {...{ session, show, modal, setSession }} />
            )}
          </section>
        </div>
      )}
      {msg && (
        <div className="toast" role="alert">
          {msg}
        </div>
      )}
    </>
  );
}
function Account({ session, show, modal, setSession }) {
  const u = session.user,
    signup = modal === "Create account",
    [seed, setSeed] = state(u?.avatar || u?.username || ""),
    google = ref();
  function done(user) {
    setSession({ ...session, user });
    show("");
  }
  effect(() => {
    if (u || !session.google) return;
    function render() {
      if (!google.current) return;
      window.google.accounts.id.initialize({
        client_id: session.google,
        callback: (r) => api("google", { token: r.credential }).then(done),
      });
      window.google.accounts.id.renderButton(google.current, {
        theme: "outline",
      });
    }
    if (window.google) return render();
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = render;
    document.head.append(script);
  }, []);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        done(
          await api(
            u ? "profile" : signup ? "signup" : "login",
            Object.fromEntries(new FormData(e.target)),
            u ? "PUT" : "POST",
          ),
        );
      }}
    >
      {u && (
        <div className="row">
          <img style={{ width: 60, height: 60 }} src={avatar(seed)} />
          <label>
            Avatar seed
            <input
              name="avatar"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
            />
          </label>
        </div>
      )}
      {(signup || u) && (
        <label>
          Username
          <input required name="username" defaultValue={u?.username} />
        </label>
      )}
      <label>
        {signup || u ? "Email" : "Email or username"}
        <input
          required
          type={signup || u ? "email" : "text"}
          name="email"
          defaultValue={u?.email}
        />
      </label>
      {u && (
        <label>
          Current password
          <input name="current" type="password" />
        </label>
      )}
      <label>
        {u ? "New password (optional)" : "Password"}
        <input
          type="password"
          name="password"
          minLength={signup || u ? 8 : 1}
          required={!u}
        />
      </label>
      <button className="primary">{u ? "Save changes" : modal}</button>
      {u ? (
        <button
          type="button"
          onClick={async () => {
            await api("logout", {});
            location.assign("/");
          }}
        >
          <LogOut />
          Sign out
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={() => show(signup ? "Sign in" : "Create account")}
          >
            {signup ? "Already registered? Sign in" : "Create account"}
          </button>
          <div ref={google} />
        </>
      )}
    </form>
  );
}
function Catalog({ list, runs, open, guard, preview }) {
  const [q, query] = state(""),
    [level, setLevel] = state("all"),
    [tag, setTag] = state(""),
    [matches, match] = state(null),
    [busy, wait] = state(false);
  const [mode, filterMode] = state("All problems");
  const solved = new Set(
    runs.filter((r) => r.status === "accepted").map((r) => r.problem),
  );
  const count = (rows) => rows.filter((r) => solved.has(r.id)).length;
  const filtered = (
    matches
      ? matches.map((id) => list.find((p) => p.id === id)).filter(Boolean)
      : list.filter((p) =>
          (p.title + " " + p.tags).toLowerCase().includes(q.toLowerCase()),
        )
  ).filter(
    (p) =>
      (mode === "All problems" ||
        (mode === "Solved" && solved.has(p.id)) ||
        (mode === "Unsolved" && !solved.has(p.id)) ||
        (mode === "Debug lab" && p.debuggable)) &&
      (!tag || p.tags.includes(tag)) &&
      (level === "all" || level === p.difficulty),
  );
  async function smart() {
    wait(true);
    try {
      const res = await api("search", { query: q });
      match(res.ids);
      if (res.local) notice("Gemini unavailable. Showing keyword matches.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="library">
        <aside>
          <section className="library-nav">
            <small>COLLECTIONS</small>
            {["All problems", "Unsolved", "Solved", "Debug lab"]
              .slice(0, preview ? 3 : 4)
              .map((m, i) => (
                <button
                  key={m}
                  className={mode === m ? "selected" : ""}
                  onClick={() => filterMode(m)}
                >
                  {[<CodeXml />, <Circle />, <CheckCircle2 />, <Sparkles />][i]}
                  <b className="grow">{m}</b>
                  <small>
                    {
                      [
                        list.length,
                        list.length - count(list),
                        count(list),
                        list.filter((p) => p.debuggable).length,
                      ][i]
                    }
                  </small>
                </button>
              ))}
          </section>
          <section className="lab">
            <div className="lab-art">
              <svg viewBox="0 0 210 90" width="100%" aria-hidden="true">
                <g fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path
                    d="M0 22H52L77 47H137L161 23H210 M0 70H50L74 46 M135 46L160 70H210"
                    opacity=".65"
                  />
                  {[20, 42, 168, 189].map((x) => (
                    <circle
                      key={x}
                      cx={x}
                      cy={x % 2 ? 70 : 22}
                      r="4"
                      fill="var(--panel)"
                    />
                  ))}
                  <rect
                    x="78"
                    y="17"
                    width="56"
                    height="56"
                    rx="16"
                    fill="var(--panel)"
                    transform="rotate(12 106 45)"
                  />
                  <path
                    d="M90 45l8 -8m-8 8 8 8m14 -16 8 8 -8 8m-4 -20 -7 24"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              </svg>
            </div>
            {preview ? (
              <>
                <h3>Python preview</h3>
                <p>
                  Explore problems and code together. Judging is available in
                  the local edition.
                </p>
              </>
            ) : (
              <>
                <h3>Debug lab</h3>
                <p>
                  Got a wrong answer in Python? Find a failing input and reveal
                  hints one at a time.
                </p>
                <button
                  onClick={() => {
                    filterMode("Debug lab");
                    query("");
                    setTag("");
                    setLevel("all");
                    match(null);
                  }}
                >
                  Explore problems <ChevronRight />
                </button>
              </>
            )}
          </section>
        </aside>
        <div className="grow">
          <div className="title row">
            <div className="grow">
              <small>PRACTICE / ALGORITHMS</small>
              <h1>{mode === "All problems" ? "Problem library" : mode}</h1>
            </div>
            <button
              className="primary"
              disabled={!filtered.length}
              onClick={() =>
                open(filtered[Math.floor(Math.random() * filtered.length)].id)
              }
            >
              <Shuffle />
              Pick random
            </button>
          </div>
          <section className="stats">
            <div className="row">
              <div
                className="ring"
                style={{
                  "--progress":
                    (count(list) / (list.length || 1)) * 360 + "deg",
                }}
              >
                <strong>{count(list)}</strong>
              </div>
              <div>
                <b>Problems solved</b>
                <p>
                  {count(list)} of {list.length} complete
                </p>
              </div>
            </div>
            {levels.map((d) => {
              const rows = list.filter((r) => r.difficulty === d);
              return (
                <div key={d} className={d}>
                  <div className="row">
                    <b className="grow">{d}</b>
                    <strong>
                      {count(rows)} <span>/ {rows.length}</span>
                    </strong>
                  </div>
                  <div className="bar">
                    <div
                      style={{
                        width: (100 * count(rows)) / (rows.length || 1) + "%",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </section>
          <div className="filters row">
            <div className="row search grow">
              <Search />
              <input
                placeholder="Search problems or topics"
                value={q}
                onChange={(e) => {
                  query(e.target.value);
                  match(null);
                }}
              />
              {matches && (
                <button
                  onClick={() => {
                    match(null);
                    query("");
                  }}
                >
                  <X />
                </button>
              )}
              <button
                title="Semantic search with Gemini"
                disabled={busy || q.length < 2}
                onClick={() => guard(smart)}
              >
                <Sparkles />
                {busy ? "Searching…" : "AI search"}
              </button>
            </div>
            <select value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">All topics</option>
              {[...new Set(list.flatMap((p) => p.tags))].sort().map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <div className="tabs">
              {["all", ...levels].map((d) => (
                <button
                  key={d}
                  className={level === d ? "selected" : ""}
                  onClick={() => setLevel(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
          <section className="catalog">
            <div className="item legend">
              <span>Status</span>
              <span>Problem</span>
              <span>Difficulty</span>
              <span>Topics</span>
            </div>
            {filtered.map((p) => (
              <button className="item" key={p.id} onClick={() => open(p.id)}>
                {solved.has(p.id) ? (
                  <CheckCircle2 className="easy" />
                ) : (
                  <Circle />
                )}
                <b>
                  <span>{String(list.indexOf(p) + 1).padStart(2, "0")}.</span>{" "}
                  {p.title}
                </b>
                <em className={p.difficulty}>{p.difficulty}</em>
                <div>
                  {p.tags.map((t) => (
                    <small key={t}>{t}</small>
                  ))}
                </div>
                <ChevronRight />
              </button>
            ))}
            {!filtered.length && <p className="pad">No matching problems.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
function History({ runs, list, open }) {
  return (
    <section>
      {!runs.length && <p className="pad">No submissions yet.</p>}
      {runs.map((r) => (
        <button
          key={r.id}
          className="entry"
          onClick={() =>
            r.language === "python"
              ? open(r.problem, "", r.code, r.language)
              : notice(
                  "This archived submission is read-only while its language is paused.",
                )
          }
        >
          <b>{list.find((p) => p.id === r.problem)?.title}</b>
          <span
            className={
              r.status === "accepted"
                ? "easy"
                : pending(r.status)
                  ? "medium"
                  : "hard"
            }
          >
            {r.language} � {pretty(r.status)}
          </span>
          <small>{new Date(r.createdAt).toLocaleString()}</small>
        </button>
      ))}
    </section>
  );
}
function Admin({ list, manage, load, open }) {
  const [runs, set] = state([]);
  effect(() => {
    api("history?all=1").then(set);
  }, [list]);
  return (
    <>
      <div className="row">
        <h1 className="grow">Manage problems</h1>
        <button className="primary" onClick={() => manage()}>
          <Plus />
          New problem
        </button>
      </div>
      <details>
        <summary>All submissions ({runs.length})</summary>
        <History {...{ runs, list, open }} />
      </details>
      {list.map((p) => (
        <div className="entry" key={p.id}>
          <b className="grow">
            {p.title} {p.is_public ? "" : "(private)"}
          </b>
          <button onClick={() => manage(p.id)}>
            <Pencil />
            Edit
          </button>
          <button
            onClick={async () => {
              if (
                confirm(
                  "Delete " + p.title + " and its submissions and comments?",
                )
              ) {
                await api("admin/" + p.id, null, "DELETE");
                load();
              }
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  );
}
function ProblemForm({ edit: p, show, load }) {
  const [cases, set] = state(
    p?.test_cases || [{ is_sample: true, input: "", expected_output: "" }],
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        await api(
          "admin" + (p ? "/" + p.id : ""),
          {
            ...f,
            time_limit: +f.time_limit,
            memory_limit: +f.memory_limit,
            tags: f.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
            starter_code: { python: f.python },
            test_cases: cases,
            is_public: !!f.is_public,
          },
          p ? "PUT" : "POST",
        );
        show("");
        load();
      }}
    >
      {["title", "slug", "tags", "time_limit", "memory_limit"].map((k) => (
        <label key={k}>
          {pretty(k)}
          <input
            name={k}
            defaultValue={p?.[k] ?? { time_limit: 1, memory_limit: 256 }[k]}
          />
        </label>
      ))}
      <select name="difficulty" defaultValue={p?.difficulty}>
        {levels.map((d) => (
          <option key={d}>{d}</option>
        ))}
      </select>
      <label>
        Description
        <textarea name="description" defaultValue={p?.description} />
      </label>
      <label>
        Starter code
        <textarea name="python" defaultValue={p?.starter_code?.python} />
      </label>
      <label>
        <input
          type="checkbox"
          name="is_public"
          defaultChecked={p?.is_public ?? true}
        />{" "}
        Public
      </label>
      {cases.map((c, i) => (
        <section className="pad" key={i}>
          {["input", "expected_output", "is_sample"].map((k) => (
            <label key={k}>
              {pretty(k)}
              {k === "is_sample" ? (
                <input
                  type="checkbox"
                  checked={c[k]}
                  onChange={() => {
                    c[k] = !c[k];
                    set([...cases]);
                  }}
                />
              ) : (
                <textarea
                  value={c[k]}
                  onChange={(e) => {
                    c[k] = e.target.value;
                    set([...cases]);
                  }}
                />
              )}
            </label>
          ))}
          <button
            type="button"
            onClick={() => set(cases.filter((x) => x !== c))}
          >
            Remove
          </button>
        </section>
      ))}
      <button
        type="button"
        onClick={() =>
          set([...cases, { input: "", expected_output: "", is_sample: false }])
        }
      >
        Add test
      </button>
      <button className="primary">Save problem</button>
    </form>
  );
}

function Workspace({
  p,
  room,
  host,
  guard,
  open,
  list,
  runs,
  setRuns,
  u,
  session,
  theme,
  back,
}) {
  const language = "python",
    [role, setRole] = state("connecting"),
    [versions, version] = state([]),
    [online, setOnline] = state(false);
  const starter = p.starter_code?.python || "# Python\n",
    key = "draft:" + u?.id + ":" + p.id + ":" + language;
  const [code, change] = state(
      p.initial ?? (room ? starter : (localStorage.getItem(key) ?? starter)),
    ),
    [tab, left] = state("Problem"),
    [panel, bottom] = state("Tests"),
    [custom, input] = state(false),
    [value, type] = state(""),
    [result, setResult] = state(null),
    [busy, wait] = state(false),
    [comments, setComments] = state([]),
    [reply, setReply] = state(null),
    [answer, setAnswer] = state(""),
    [thinking, think] = state(false),
    [members, membersSet] = state([]),
    [chat, messages] = state([]),
    [idx, select] = state(0);
  const editor = ref(),
    ws = ref(),
    box = ref(),
    cleanup = ref();
  const verdict = runs.find((r) => r.id === result?.id && r.id) || result;
  const samples = p.test_cases.filter((t) => t.is_sample);
  function send(msg) {
    if (ws.current?.readyState === 1) ws.current.send(JSON.stringify(msg));
  }
  function update(s) {
    change(s);
    if (!room) localStorage.setItem(key, s);
  }
  function replaceCode(s) {
    if (room && role !== "host" && role !== "editor") return;
    if (editor.current)
      editor.current.executeEdits("load", [
        { range: editor.current.getModel().getFullModelRange(), text: s },
      ]);
    update(s);
  }
  function mount(e) {
    editor.current = e;
    if (!room) return;
    e.updateOptions({ readOnly: true });
    import("./shared.js").then(({ bind }) => {
      if (!e.getModel()) return;
      cleanup.current = bind(e, room, u, ws, (m) => {
        if (m.closed) {
          notice("Room closed or access denied");
          back();
        }
        if (m.members) {
          membersSet(m.members);
          setRole(m.role);
          setOnline(true);
        }
        if (m.offline) setOnline(false);
        if (m.chat) messages((old) => [...old.slice(-99), m]);
      });
    });
  }
  effect(() => () => cleanup.current?.(), []);
  async function versionsList() {
    version(await api("rooms/" + room + "/versions"));
  }
  async function manage(action, username, role) {
    await api("rooms/" + room + "/manage", { action, username, role });
    if (action === "save") versionsList();
    if (action === "close") back();
  }
  function drag(e, vertical) {
    const rect = box.current.getBoundingClientRect();
    function move(ev) {
      const n = vertical
        ? (ev.clientX - rect.left) / rect.width
        : (ev.clientY - rect.top) / rect.height;
      box.current.style.setProperty(
        vertical ? "--width" : "--height",
        Math.min(78, Math.max(23, n * 100)) + "%",
      );
    }
    window.addEventListener("pointermove", move);
    window.addEventListener(
      "pointerup",
      () => window.removeEventListener("pointermove", move),
      { once: true },
    );
  }
  async function run(submit) {
    wait(true);
    select(0);
    bottom("Verdict");
    setResult(null);
    try {
      const r = await api((submit ? "submit/" : "run/") + p.id, {
        code: editor.current?.getValue() ?? code,
        language,
        input: custom && !submit ? value : undefined,
      });
      setResult(r);
      if (submit)
        setRuns((old) => (old.some((x) => x.id === r.id) ? old : [r, ...old]));
    } finally {
      wait(false);
    }
  }
  async function ask(action, question = "") {
    left("Mentor");
    think(true);
    try {
      const data = await api("mentor/" + p.id, {
        action,
        question,
        code,
        verdict: JSON.stringify(verdict?.results || []).slice(0, 5000),
      });
      setAnswer(data.answer);
    } finally {
      think(false);
    }
  }
  function discussion() {
    bottom("Discuss");
    api("comments/" + p.id).then(setComments);
  }
  const related = list
    .filter((r) => r.id !== p.id && r.tags.some((t) => p.tags.includes(t)))
    .sort(
      (a, b) =>
        b.tags.filter((t) => p.tags.includes(t)).length -
        a.tags.filter((t) => p.tags.includes(t)).length,
    )
    .slice(0, 3);
  const cases = panel === "Tests" ? samples : verdict?.results || [],
    test = cases[idx] || cases[0];
  return (
    <div ref={box} className="workspace">
      <section className="details">
        <div className="toolbar">
          <button title="Back" onClick={back}>
            <ArrowLeft />
          </button>
          {["Problem", "History", "Mentor"].map((t) => (
            <button
              key={t}
              className={t === tab ? "selected" : ""}
              onClick={() => (t === "Problem" ? left(t) : guard(() => left(t)))}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="scroll pad">
          {tab === "Problem" ? (
            <>
              <h2>{p.title}</h2>
              <div className="row">
                <em className={p.difficulty}>{p.difficulty}</em>
                <small>
                  {p.time_limit} s · {p.memory_limit} MB
                </small>
              </div>
              <article>{md(p.description)}</article>
              {samples.map((t, i) => (
                <div key={i}>
                  <b>Example {i + 1}</b>
                  <pre>
                    Input{"\n"}
                    {t.input}
                    {"\n\n"}Output{"\n"}
                    {t.expected_output}
                  </pre>
                </div>
              ))}
              <h3>Related problems</h3>
              {related.map((r) => (
                <button key={r.id} onClick={() => open(r.id)}>
                  {r.title}
                  <ChevronRight />
                </button>
              ))}
            </>
          ) : tab === "History" ? (
            <History
              list={list}
              runs={runs.filter((r) => r.problem === p.id)}
              open={(id, x, s, l) => {
                if (!room) {
                  if (l !== language) return;
                  change(s);
                  localStorage.setItem(
                    "draft:" + u?.id + ":" + p.id + ":" + l,
                    s,
                  );
                } else if (l === language) replaceCode(s);
                left("Problem");
              }}
            />
          ) : (
            <>
              <p>
                {session.ai
                  ? "Mentor requests send this code and the current result to Gemini."
                  : "Local practice prompts · Gemini is disabled"}
              </p>
              <div className="row wrap">
                {[
                  "Explain problem",
                  "Review code",
                  "Analyze complexity",
                  "Diagnose failure",
                  "Debug hints",
                  "Socratic hint 1",
                  "Socratic hint 2",
                  "Socratic hint 3",
                ].map((a) => (
                  <button
                    className="outline"
                    disabled={thinking}
                    key={a}
                    onClick={() => ask(a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask("Answer question", e.target.q.value);
                }}
              >
                <input name="q" required placeholder="Ask about your code" />
                <button disabled={thinking}>
                  <Send />
                </button>
              </form>
              <article>{thinking ? "Thinking…" : md(answer)}</article>
            </>
          )}
        </div>
      </section>
      <div className="vertical" onPointerDown={(e) => drag(e, true)} />
      <section className="editor">
        <div className="toolbar">
          <CodeXml />
          <b>Python 3</b>
          {session.judging === false && (
            <small>Preview � execution offline</small>
          )}
          <span className="grow" />
          {room ? (
            <>
              <button
                title="Copy invite"
                onClick={() =>
                  navigator.clipboard
                    .writeText(location.href)
                    .then(() => notice("Invite copied"))
                }
              >
                <Copy />
                {room} · {members.length}
              </button>
              <button onClick={() => open(p.id, "", code, language)}>
                Leave
              </button>
            </>
          ) : (
            <button
              title="Start pair programming"
              onClick={() => host(p.id, code, language)}
            >
              <Users />
            </button>
          )}
          <button
            title="Reset code"
            onClick={() => {
              if (confirm("Restore starter code?")) replaceCode(starter);
            }}
          >
            <RotateCcw />
          </button>
          <button
            className="outline"
            disabled={busy || session.judging === false}
            onClick={() => guard(() => run(false))}
          >
            <Play />
            Run
          </button>
          <button
            className="primary"
            disabled={
              busy || session.judging === false || pending(verdict?.status)
            }
            onClick={() => guard(() => run(true))}
          >
            Submit
          </button>
        </div>
        <div className="surface">
          <React.Suspense fallback={<p>Loading editor…</p>}>
            <Editor
              theme={theme === "dark" ? "vs-dark" : "vs"}
              value={room ? undefined : code}
              language={language}
              onChange={update}
              onMount={mount}
            />
          </React.Suspense>
        </div>
      </section>
      <div className="horizontal" onPointerDown={(e) => drag(e, false)} />
      <section className="console">
        <div className="toolbar">
          {[
            "Tests",
            "Verdict",
            "Discuss",
            ...(room ? ["Chat", "Room"] : []),
          ].map((t) => (
            <button
              key={t}
              className={panel === t ? "selected" : ""}
              onClick={() => {
                select(0);
                if (t === "Room") versionsList();
                t === "Discuss" ? guard(discussion) : bottom(t);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="scroll pad">
          {panel === "Room" ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <b>
                  {online ? "Connected" : "Reconnecting"} � {role}
                </b>
                {role === "host" && (
                  <>
                    <button className="outline" onClick={() => manage("save")}>
                      Save version
                    </button>
                    <button
                      className="hard"
                      onClick={() =>
                        confirm("Close the room for everyone?") &&
                        manage("close")
                      }
                    >
                      Close room
                    </button>
                  </>
                )}
              </div>
              {members.map((n) => (
                <div key={n} className="row">
                  <b>{n}</b>
                  {role === "host" &&
                    n !== u.username &&
                    ["viewer", "editor"].map((r) => (
                      <button key={r} onClick={() => manage("role", n, r)}>
                        Make {r}
                      </button>
                    ))}
                </div>
              ))}
              <p>
                Room code � <code>{room}</code>
              </p>
              <h3>Version history</h3>
              {versions.map((v) => (
                <details className="version" key={v.id}>
                  <summary>{new Date(v.created).toLocaleString()}</summary>
                  <pre>{v.code}</pre>
                  {role === "host" && (
                    <button
                      className="outline"
                      onClick={() => replaceCode(v.code)}
                    >
                      Restore
                    </button>
                  )}
                </details>
              ))}
            </>
          ) : panel === "Discuss" || panel === "Chat" ? (
            <>
              {panel === "Chat" && <p>In room · {members.join(", ")}</p>}
              {(panel === "Chat" ? chat : comments).map((m, i) => (
                <div key={i}>
                  <b>{m.author}</b>{" "}
                  {m.parent &&
                    "↳ @" +
                      comments.find((c) => c.id === m.parent)?.author}{" "}
                  {m.content || m.chat}{" "}
                  {m.content && (
                    <button onClick={() => setReply(m)}>Reply</button>
                  )}
                </div>
              ))}
              {reply && panel === "Discuss" && (
                <button onClick={() => setReply(null)}>
                  Reply to {reply.author}
                  <X />
                </button>
              )}
              <form
                className="row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = e.target;
                  if (panel === "Chat") send({ chat: f.text.value });
                  else {
                    await api("comments/" + p.id, {
                      content: f.text.value,
                      parent: reply?.id,
                    });
                    setReply(null);
                    discussion();
                  }
                  f.reset();
                }}
              >
                <input
                  name="text"
                  required
                  maxLength={2000}
                  placeholder="Write a message"
                />
                <button className="primary">
                  <Send />
                </button>
              </form>
            </>
          ) : (
            <>
              {panel === "Verdict" && (
                <div className="row">
                  <b
                    className={
                      verdict?.status === "accepted"
                        ? "easy"
                        : pending(verdict?.status)
                          ? "medium"
                          : "hard"
                    }
                  >
                    {busy
                      ? "Running…"
                      : pretty(verdict?.status) ||
                        "Run or submit your code to see results."}
                  </b>
                  {cases.length > 0 && (
                    <small>
                      {cases.filter((t) => t.status === "accepted").length}/
                      {cases.length} passed ·{" "}
                      {Math.round(verdict.runtime * 1000)} ms · {verdict.memory}{" "}
                      KB
                    </small>
                  )}
                  {verdict?.error}
                </div>
              )}
              {panel === "Verdict" &&
                p.debuggable &&
                verdict?.status === "wrong_answer" &&
                verdict.id &&
                verdict.language === "python" && (
                  <Report key={verdict.id} api={api} sid={verdict.id} />
                )}
              <div className="row wrap">
                {cases.map((c, i) => (
                  <button
                    key={i}
                    className={
                      (idx === i && !(custom && panel === "Tests")
                        ? "selected "
                        : "") +
                      (c.status
                        ? c.status === "accepted"
                          ? "easy"
                          : "hard"
                        : "")
                    }
                    onClick={() => {
                      select(i);
                      if (panel === "Tests") input(false);
                    }}
                  >
                    Case {i + 1}
                  </button>
                ))}
                {panel === "Tests" && (
                  <button
                    className={custom ? "selected" : ""}
                    onClick={() => input(true)}
                  >
                    Custom input
                  </button>
                )}
              </div>
              {panel === "Tests" && custom ? (
                <textarea
                  placeholder="Enter stdin"
                  value={value}
                  onChange={(e) => type(e.target.value)}
                />
              ) : (
                test && (
                  <>
                    <b>{pretty(test.status)}</b>
                    {test.hidden ? (
                      <p>Hidden test</p>
                    ) : (
                      <div className="row wrap">
                        {Object.entries({
                          Input: test.input,
                          Expected: test.expected_output ?? test.expected,
                          Output: test.stdout,
                          Error: test.error || undefined,
                        }).map(
                          ([k, v]) =>
                            v != null && (
                              <div className="grow" key={k}>
                                <small>{k}</small>
                                <pre>{v}</pre>
                              </div>
                            ),
                        )}
                      </div>
                    )}
                  </>
                )
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
