import os, secrets, json, time, redis, psycopg, requests
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pathlib import Path


def db():
    return psycopg.connect(
        os.getenv("DATABASE_URL", ""), row_factory=dict_row, connect_timeout=4
    )


def uid():
    return secrets.token_hex(12)


cache = redis.Redis.from_url(
    os.getenv("REDIS_URL", "redis://cache"),
    decode_responses=True,
    socket_timeout=3,
    socket_connect_timeout=2,
)


def beat():
    Path("/tmp/live").touch()


def one(sql, args=()):
    with db() as c:
        return c.execute(sql, args).fetchone()


def rows(sql, args=()):
    with db() as c:
        return c.execute(sql, args).fetchall()


class MentorError(Exception):
    pass


def generate(prompt, *, explain_errors=False, budget=36):
    """Try an alternate model on transient failures. Never log keys, prompts or responses."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    reason = "Gemini is not configured on the server."
    started = time.monotonic()
    models = ("gemini-3.1-flash-lite", "gemini-flash-latest")
    for index, model in enumerate(models if key else ()):
        remaining = budget - (time.monotonic() - started)
        if remaining < 2:
            break
        seconds = min(remaining, budget * 0.45) if index == 0 else remaining
        status = None
        retry = True
        try:
            response = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"maxOutputTokens": 4096},
                },
                timeout=(min(5, seconds / 4), seconds * 0.75),
            )
            status = response.status_code
            if status == 200:
                data = response.json()
                candidate = (data.get("candidates") or [{}])[0]
                parts = candidate.get("content", {}).get("parts", [])
                text = "".join(
                    part.get("text", "") for part in parts if not part.get("thought")
                ).strip()
                if text and candidate.get("finishReason") in ("STOP", None):
                    print(
                        "Gemini",
                        model,
                        status,
                        round(time.monotonic() - started, 2),
                        "seconds",
                    )
                    return text
                if data.get("promptFeedback", {}).get("blockReason") or candidate.get(
                    "finishReason"
                ) in ("SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT"):
                    reason = "Gemini declined this request. Try a different question."
                    retry = False
                else:
                    reason = (
                        "Gemini returned an incomplete answer. Try a shorter question."
                    )
            elif status in (401, 403):
                reason = "Gemini denied access. Check the server key and project permissions."
                retry = False
            elif status == 429:
                reason = (
                    "Gemini reached a usage limit. Wait a minute before trying again."
                )
            elif status == 400:
                reason = "Gemini rejected the request. Check the model configuration and API key."
                retry = False
            else:
                reason = (
                    f"Gemini is temporarily unavailable (HTTP {status}). Please retry."
                )
                retry = status in (404, 408) or status >= 500
        except requests.Timeout:
            reason = "Gemini took too long to respond. Please retry."
        except requests.RequestException:
            reason = "The server could not connect to Gemini. Please retry."
        except (ValueError, TypeError, AttributeError):
            reason = "Gemini returned an unreadable response. Please retry."
        print("Gemini", model, status, round(time.monotonic() - started, 2), reason)
        if not retry:
            break
    if explain_errors:
        raise MentorError(reason)
    return None
