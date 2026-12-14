from .common import *
from .judge import evaluate
from .diagnostics import diagnose

kind = os.getenv("KIND", "judge")
consumer = uid()
group = "workers"


def handle(key):
    token = uid()
    with db() as c:
        row = c.execute(
            """UPDATE outbox SET attempt=attempt+1,token=%s,lease=now()+interval '50 seconds'
    WHERE id=%s AND kind=%s AND NOT finished AND available<=now() AND (lease IS NULL OR lease<now()) RETURNING attempt""",
            (token, key, kind),
        ).fetchone()
        if not row:
            stale = c.execute(
                "SELECT finished,token FROM outbox WHERE id=%s", (key,)
            ).fetchone()
            return not stale or stale["finished"] or stale["token"] is None
        if kind == "judge":
            job = c.execute(
                "UPDATE submissions SET lifecycle='running',status='running' WHERE id=%s RETURNING *",
                (key,),
            ).fetchone()
        else:
            job = c.execute(
                "SELECT s.* FROM submissions s JOIN diagnostics d ON d.submission=s.id WHERE d.id=%s",
                (key,),
            ).fetchone()
            c.execute("UPDATE diagnostics SET state='running' WHERE id=%s", (key,))
        if not job:
            c.execute("UPDATE outbox SET finished=true WHERE id=%s", (key,))
            return True
        p = c.execute(
            "SELECT * FROM problems WHERE id=%s", (job["problem"],)
        ).fetchone()

    def renew():
        beat()
        if not one(
            "UPDATE outbox SET lease=now()+interval '50 seconds' WHERE id=%s AND token=%s RETURNING id",
            (key, token),
        ):
            raise RuntimeError("Expired attempt")

    try:
        result = (
            evaluate(p, job["code"], p["test_cases"], job["language"], renew)
            if kind == "judge"
            else diagnose(p, job, renew)
        )
    except Exception as e:
        print("infrastructure", key, type(e).__name__)
        result = None
    with db() as c:
        if not c.execute(
            "SELECT 1 FROM outbox WHERE id=%s AND token=%s AND NOT finished FOR UPDATE",
            (key, token),
        ).fetchone():
            return True
        if result is None and row["attempt"] < 3:
            c.execute(
                "UPDATE outbox SET sent=NULL,lease=NULL,token=NULL,available=now()+%s*interval '1 second' WHERE id=%s",
                (2 ** row["attempt"], key),
            )
            return True
        state = "completed" if result else "infrastructure_failed"
        if kind == "judge":
            r = result or {}
            c.execute(
                """UPDATE submissions SET lifecycle=%s,status=%s,verdict=%s,results=%s,runtime=%s,memory=%s,"updatedAt"=now() WHERE id=%s""",
                (
                    state,
                    r.get("status", "internal_error"),
                    r.get("status"),
                    Jsonb(r.get("results", [])),
                    r.get("runtime"),
                    r.get("memory"),
                    key,
                ),
            )
        else:
            c.execute(
                "UPDATE diagnostics SET state=%s,report=%s WHERE id=%s",
                (state, Jsonb(result), key),
            )
        c.execute(
            "UPDATE outbox SET finished=true,sent=CASE WHEN %s THEN sent ELSE NULL END WHERE id=%s",
            (bool(result), key),
        )
    cache.publish("verdict", job["user"])
    return True


while True:
    beat()
    try:
        try:
            cache.xgroup_create(kind, group, "0", mkstream=True)
        except redis.ResponseError as e:
            if "BUSYGROUP" not in str(e):
                raise
        pending = cache.xautoclaim(kind, group, consumer, 51000, "0-0", count=1)[1]
        if not pending:
            data = cache.xreadgroup(group, consumer, {kind: ">"}, count=1, block=1500)
            if not data:
                continue
            pending = data[0][1]
        for mid, fields in pending:
            if handle(fields["job"]):
                cache.xack(kind, group, mid)
    except Exception as e:
        print(type(e).__name__, str(e)[:150])
        time.sleep(1)
