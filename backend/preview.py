"""Single-instance Render preview. No Docker socket or code execution."""
import os
import signal
import subprocess
import sys
import time

if not os.environ.get("DATABASE_URL"):
    raise SystemExit("DATABASE_URL is required")
if os.getenv("JUDGING_ENABLED") != "0":
    raise SystemExit("The preview does not include an isolated compiler")

subprocess.run([sys.executable, "-m", "backend.init"], check=True)
children = []

def stop(*_):
    for p in children:
        p.terminate()
    raise SystemExit(0)

signal.signal(signal.SIGTERM, stop)
try:
    for cmd in (
        [sys.executable, "-m", "uvicorn", "backend.api:app", "--host", "127.0.0.1", "--port", "8000"],
        ["node", "realtime/server.js"],
        ["node", "realtime/gateway.js"],
    ):
        children.append(subprocess.Popen(cmd))
    while all(p.poll() is None for p in children):
        time.sleep(1)
    raise SystemExit("A preview service exited")
finally:
    for p in children:
        if p.poll() is None:
            p.terminate()
