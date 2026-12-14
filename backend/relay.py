from .common import *


# Mark sent only after XADD succeeds. Re-publish stalled jobs if Redis loses state.
def relay():
    with db() as c:
        jobs = c.execute(
            """SELECT id,kind,finished FROM outbox WHERE available<=now() AND
    ((sent IS NULL) OR (NOT finished AND sent<now()-interval '2 minutes' AND coalesce(lease,now())<=now()))
    ORDER BY available LIMIT 20 FOR UPDATE SKIP LOCKED"""
        ).fetchall()
        for j in jobs:
            cache.xadd(
                "dead" if j["finished"] else j["kind"],
                {"job": j["id"], "kind": j["kind"]},
            )
            c.execute("UPDATE outbox SET sent=now() WHERE id=%s", (j["id"],))


while True:
    beat()
    try:
        relay()
    except Exception as e:
        print(type(e).__name__)
        time.sleep(1)
    time.sleep(0.4)
