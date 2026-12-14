# Submittery 2.0 · V8

The Python-only edition runs on Docker Desktop. Start the stack below, then open [Submittery](http://127.0.0.1:5175). Create an account on a new installation. Imported V7 accounts keep their credentials.

## Project layout

| Folder | Contents |
|---|---|
| [client](client/) | React interface, HTML entry point and PostCSS configuration |
| [backend](backend/) | FastAPI, Python requirements, judge workers and diagnostics |
| [realtime](realtime/) | Express gateway and collaborative editing |
| [db](db/) | PostgreSQL schema, catalog and migration script |
| [docker](docker/) | Python, Node.js and Render image definitions |
| [tests](tests/) | Browser, integration and load tests with verification notes |

Run the commands below from the repository root.

## Try it

1. Sign in, choose **Debug lab**, and open **Two Sum**.
2. Submit `print(0)` in Python. In Verdict, click **Find a counterexample** and reveal the hints. Debugging applies to saved Wrong Answer submissions on 15 supported problems. Run uses samples or custom stdin and does not save a submission.
3. Use the people button above the editor to host a room. Copy the invitation and open it in a second signed-in browser profile on this computer. In **Room**, the host can change roles, save and restore checkpoints, or close the room. Invitations grant editor access initially. Only share them with people who should be able to edit. Chat is transient.
4. This edition supports Python 3 only. Programs read standard input and write standard output.

## Local deployment

Use PowerShell 7, Node 24 and Docker Desktop in Linux container mode. From this directory run `./start.ps1` for initial setup. For the installed copy use `docker compose up -d --wait`. Check `docker compose ps` and `docker compose logs --tail 50`. Stop with `docker compose stop`. The PostgreSQL and Redis volumes persist. Removing volumes destroys data. Treat .local, .env, backups and the database as private.

The bootstrap script installs missing Node dependencies, builds a missing frontend, prepares the Python execution image and builds Compose services. Rebuild client edits with `npm.cmd run build`. Restart the affected service for backend source changes. A Python 3.11 .venv is installed for tooling. Runtime Python services run inside Docker.

Defaults are 127.0.0.1 ports 5175 for web and 5438 for PostgreSQL. The database and user are submittery8 and submittery. POSTGRES_PASSWORD in .env is used at initialization. The optional GOOGLE_CLIENT_ID and GEMINI_API_KEY were carried over. Google may need the new origin registered. Gemini receives code, problem context and evidence on mentor or diagnostic requests and receives catalog metadata and search queries for AI search. Without it, local diagnostic checks and progressive hints still work. Set RESTRICTED=1 and recreate the API container to disable assistant endpoints.

The Git repository includes only the problem catalog. Existing installations keep their local data. `db/migrate.py` is a one-time migration for an empty V8 database before init. It streams a PostgreSQL data dump from submitteryv7-db-1 into a transaction and rejects populated targets. The versioned schema extension is db/v8.sql. On first initialization public Python templates are replaced with starter scaffolds. An empty installation seeds 45 problems and generates .local/admin-password. Migrated admins keep their credentials.

## Architecture and contracts

- The web gateway serves React JSX, Tailwind utilities, custom CSS and Monaco. It proxies same-origin REST and WebSocket traffic. The local deployment uses HTTP on loopback.
- FastAPI owns session issuance, profiles, catalog and submissions. RS256 tokens include expiration, issuer and audience. The realtime services only mount the verification key. The shared database uses one local service account. Table ownership is enforced by application code.
- Express owns comments and rooms. A custom provider binds Y.Text to Monaco. Binary frames use a one-byte discriminator for state vectors (0), updates (1) or awareness (2). Text frames carry membership and chat. PostgreSQL stores accepted updates under a room lock, with checkpoints every 50 edits and on request. Redis Pub/Sub distributes deltas. Periodic state-vector exchanges repair missed changes. Offline changes survive a temporary disconnect while the tab stays open. Reloading an offline tab can lose unsent changes.
- POST /api/submit/{problemId} stores code and an outbox job in a single transaction. PostgreSQL rejects later changes to code and language. The relay retries delivery to Redis Streams. Two Python workers use consumer groups, leases, attempt tokens, conditional writes, recovery and acknowledgement after commit. The lifecycle and verdict are separate. Normal wrong answers and timeouts are final. Exhausted infrastructure failures are routed to the dead stream. GET /api/history is authoritative after a missed notification.
- Only the internal compiler mounts the Docker socket. Each test uses a disposable container with networking disabled, a read-only root, bounded temporary storage, non-root execution, no extra capabilities, CPU, memory, process and time limits. Hidden case details stay out of verdicts. This is a trusted local development deployment. Docker socket access is highly privileged. Do not expose this stack to untrusted public traffic.
- POST /api/debug/{submissionId} creates a separate diagnostic job. GET /api/debug/{jobId} returns progress and evidence. The AI worker runs up to 15 candidate executions with a 40-second search budget checked before each attempt, excludes existing tests, checks independent reference functions, tries smaller failing inputs and requests progressive hints. No mismatch means the search was inconclusive. pgvector ranks hashed Python AST features within a problem. The worker checks matching outputs before using an example as context. This is structural retrieval. Explanations remain hypotheses.
- The API uses JSON, a session cookie and an error field for application errors. See backend/api.py and realtime/server.js for the routes. FastAPI's generated schema is available inside the API container at /openapi.json.

## Hosting options

The full local judge requires a Docker host that can create a sandbox per case. The optional `render.yaml` and `docker/Render.Dockerfile` describe a single-instance web preview with a new PostgreSQL database. The preview disables execution, submissions and diagnostics at the API boundary. It does not mount the Docker socket or run judge workers. Its signing keys live on the instance, so a new instance requires users to sign in again. AI and Google login need separately configured credentials. Never upload your local .env, keys, or database.

## Repeatable tests

Use the dedicated test project to avoid creating test accounts or interrupting regular jobs. It uses separate database and Redis volumes, separate keys, port 5188 and no live Google or Gemini integration. It shares source and frontend build files. On constrained machines, stop the normal V8 stack during heavy testing.

```powershell
./tests/up.ps1
node tests/integration.mjs
node tests/smoke.mjs
node tests/integration.mjs --recovery
node tests/integration.mjs --rooms
.venv/Scripts/python.exe -m tests.oracles
docker compose -p submittery8test exec -T api python -m backend.evaluation
Get-Content tests/load.js -Raw | docker run --rm -i --network submittery8test_default grafana/k6:latest run --quiet -
docker compose -p submittery8test stop
```

The recovery test deliberately interrupts the test workers and Redis, replays a completed job, and restarts the two test collaboration servers. The room-only test repeats the restart and document checks. Chrome is required for tests/smoke.mjs. See [verification notes](tests/README.md) for measured results and limits.
