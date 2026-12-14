from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Literal
import docker, json, base64, threading
from pathlib import Path

app = FastAPI()
client = docker.from_env(timeout=12)
slots = threading.BoundedSemaphore(3)


class Task(BaseModel):
    language: Literal["python"] = "python"
    code: str = Field(max_length=64000)
    data: str = Field(max_length=64000)
    limit: float = Field(gt=0, le=10)
    memory: int = Field(ge=32, le=512)


@app.get("/health")
def health():
    return client.ping()


@app.post("/execute")
def execute(t: Task):
    payload = base64.b64encode(
        json.dumps([t.code, t.data, t.limit, t.memory], ensure_ascii=False).encode()
    ).decode()
    if len(payload) > 125000:
        raise HTTPException(413, "Execution payload too large")
    with slots:
        container = None
        try:
            mem = str(t.memory) + "m"
            container = client.containers.create(
                "python:3.11-slim",
                entrypoint=["python3", "-I", "-c"],
                command=[Path("backend/runner.py").read_text(), payload],
                network_disabled=True,
                network_mode="none",
                read_only=True,
                user="65534:65534",
                cap_drop=["ALL"],
                security_opt=["no-new-privileges"],
                tmpfs={"/tmp": "rw,nosuid,nodev,size=8m,noexec"},
                working_dir="/tmp",
                mem_limit=mem,
                memswap_limit=mem,
                pids_limit=48,
                nano_cpus=1000000000,
                labels={"submittery": "v8-sandbox"},
            )
            container.start()
            result = container.wait(timeout=t.limit + 16)
            if result["StatusCode"] == 137:
                return {"status": "memory_limit_exceeded"}
            if result["StatusCode"] != 0:
                raise RuntimeError("Runner unavailable")
            return json.loads(container.logs(stderr=False))
        finally:
            if container:
                container.remove(force=True, v=True)
