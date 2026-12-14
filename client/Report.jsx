import React, { useState, useEffect } from "react";
export default function Report({ api, sid }) {
  const [job, set] = useState(null),
    [level, show] = useState(1);
  useEffect(() => {
    if (!job?.id || !["queued", "running"].includes(job.state)) return;
    const timer = setTimeout(
      () =>
        api("debug/" + job.id)
          .then(set)
          .catch(() => set(null)),
      1300,
    );
    return () => clearTimeout(timer);
  }, [job]);
  const r = job?.report;
  if (!job)
    return (
      <div className="diagnostic">
        <button
          className="primary"
          onClick={() => api("debug/" + sid, {}).then(set)}
        >
          Find a counterexample
        </button>
        <small>
          Tests the submitted Python code. If enabled, Gemini receives the code
          and verified example.
        </small>
      </div>
    );
  if (!r)
    return (
      <p>
        {job.state === "infrastructure_failed"
          ? "Diagnostic worker unavailable."
          : "Testing fresh inputs… " + job.state}
      </p>
    );
  if (!r.found)
    return (
      <p>
        {r.message} · {r.attempts} attempts
      </p>
    );
  return (
    <div className="diagnostic">
      <b>Verified counterexample</b> · {r.attempts} runs
      <div className="row wrap">
        {["input", "actual", "expected"].map((k) => (
          <div key={k} className="grow">
            <small>{k}</small>
            <pre>{r[k] || "(empty)"}</pre>
          </div>
        ))}
      </div>
      <b>Possible explanation</b>
      {r.hints.slice(0, level).map((h, i) => (
        <p key={i}>
          {i + 1}. {h}
        </p>
      ))}
      {level < r.hints.length && (
        <button className="outline" onClick={() => show(level + 1)}>
          Reveal next hint
        </button>
      )}
    </div>
  );
}
