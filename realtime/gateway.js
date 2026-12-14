import express from "express";
import proxy from "http-proxy";
import { rateLimit } from "express-rate-limit";
const app = express(),
  bridge = proxy.createProxyServer({});
const host = process.env.RENDER_EXTERNAL_HOSTNAME;
const realtime = process.env.REALTIME_URL || "http://realtime:3000";
const api = process.env.API_URL || "http://api:8000";
if (host) app.set("trust proxy", 1);
app.get("/health", async (_, res) => {
  try {
    const checks = await Promise.all(
      [api, realtime].map((url) =>
        fetch(url + "/health", { signal: AbortSignal.timeout(3500) }),
      ),
    );
    res.sendStatus(checks.every((c) => c.ok) ? 200 : 503);
  } catch {
    res.sendStatus(503);
  }
});
app.use(express.static("dist"));
const local = (r) =>
  host
    ? r.headers.host === host &&
      (!r.headers.origin || r.headers.origin === "https://" + host)
    : /^(localhost|127\.0\.0\.1):\d+$/.test(r.headers.host) &&
      (!r.headers.origin || r.headers.origin === "http://" + r.headers.host);
const limit = (n) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    message: { error: "Please wait a minute before retrying." },
  });
app.use(
  [
    "/api/login",
    "/api/signup",
    "/api/run",
    "/api/submit",
    "/api/mentor",
    "/api/search",
  ],
  limit(24),
);
app.use("/api", limit(800));
app.use((r, res) => {
  if (!local(r)) return res.sendStatus(403);
  if (+r.headers["content-length"] > 600000) return res.sendStatus(413);
  const target = /^\/api\/(rooms|comments)(\/|$)/.test(r.url) ? realtime : api;
  bridge.web(r, res, { target }, () =>
    res.status(503).json({ error: "Service restarting" }),
  );
});
app
  .listen(Number(process.env.PORT || 3000), "0.0.0.0")
  .on("upgrade", (r, s, h) => {
    if (!local(r) || !r.headers.origin) return s.destroy();
    bridge.ws(r, s, h, { target: realtime.replace(/^http/, "ws") }, () =>
      s.destroy(),
    );
  });
