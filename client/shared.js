import * as Y from "yjs";
import { MonacoBinding } from "y-monaco";
import {
  Awareness,
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
} from "y-protocols/awareness";
export function bind(editor, room, user, ws, receive) {
  const doc = new Y.Doc(),
    text = doc.getText("code"),
    aw = new Awareness(doc);
  let role,
    ready = false,
    alive = true,
    conn;
  editor.updateOptions({ readOnly: true });
  const binding = new MonacoBinding(
    text,
    editor.getModel(),
    new Set([editor]),
    aw,
  );
  aw.setLocalStateField("user", { name: user.username });
  function send(k, data) {
    if (conn?.readyState === 1) {
      const p = new Uint8Array(1 + data.length);
      p[0] = k;
      p.set(data, 1);
      conn.send(p);
    }
  }
  const presence = () => send(2, encodeAwarenessUpdate(aw, [doc.clientID]));
  aw.on("update", (_, origin) => {
    if (origin === "local") presence();
  });
  doc.on("update", (delta, origin) => {
    if (origin !== "server" && role !== "viewer") send(1, delta);
  });
  function open() {
    if (!alive) return;
    conn = ws.current = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/" +
        room,
    );
    conn.binaryType = "arraybuffer";
    conn.onopen = () => {
      send(0, Y.encodeStateVector(doc));
      presence();
    };
    conn.onmessage = (e) => {
      if (typeof e.data === "string") {
        const m = JSON.parse(e.data);
        if (m.role) {
          role = m.role;
          editor.updateOptions({ readOnly: !ready || role === "viewer" });
        }
        receive(m);
        return;
      }
      const bytes = new Uint8Array(e.data),
        delta = bytes.subarray(1);
      if (bytes[0] === 0) {
        send(0, Y.encodeStateVector(doc));
        if (role && role !== "viewer") {
          const missing = Y.encodeStateAsUpdate(doc, delta);
          if (missing.length > 2) send(1, missing);
        }
      } else if (bytes[0] === 1) {
        Y.applyUpdate(doc, delta, "server");
        ready = true;
        editor.updateOptions({ readOnly: !role || role === "viewer" });
      } else applyAwarenessUpdate(aw, delta, "server");
    };
    conn.onclose = (e) => {
      if (!alive) return;
      if (e.code === 4005) return location.reload();
      if (e.code === 4003) {
        editor.updateOptions({ readOnly: true });
        receive({ closed: true });
        return;
      }
      receive({ offline: true });
      setTimeout(open, 1100);
    };
  }
  open();
  return () => {
    alive = false;
    conn?.close();
    binding.destroy();
    aw.destroy();
    doc.destroy();
  };
}
