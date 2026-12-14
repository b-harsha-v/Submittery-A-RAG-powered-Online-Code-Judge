<div align="center">

# 🚀 Submittery 2.0

**A distributed Python online judge with collaborative editing and AI debugging**

![Submittery](https://img.shields.io/badge/Submittery-v8-7852E9?style=for-the-badge)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-317640?style=for-the-badge&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Streams-DC382D?style=for-the-badge&logo=redis&logoColor=white)

![React](https://img.shields.io/badge/React-JavaScript-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Yjs](https://img.shields.io/badge/Yjs-CRDT-7852E9?style=for-the-badge)
![Docker](https://img.shields.io/badge/Docker-Sandbox-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Gemini-AI%20Hints-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)

[Architecture](#architecture) · [Distributed judging](#distributed-judging) · [AI debugging](#ai-debugging) · [Quick start](#quick-start) · [Test results](tests/README.md)

</div>

Two programmers can edit the same solution in Monaco, submit a snapshot, and keep coding while workers run the tests. If a hidden case fails, **Debug Lab** can generate a fresh input that reproduces the mistake, show what the program printed, and reveal hints one at a time.

| Practice | Execution | Debug Lab | Collaboration |
| --- | --- | --- | --- |
| 45 problems across three difficulty levels | 141 test cases, each run in a fresh Python container | 15 supported problems and 30 verified failure examples | Two realtime replicas in the default Compose stack |

## Architecture

The browser uses one origin for HTTP and WebSockets. **FastAPI** manages accounts, problems, submissions and diagnostic requests. **Express** manages rooms, discussions and live updates. PostgreSQL stores the durable state that both services need after a restart.

```mermaid
flowchart TB
    UI["React · JavaScript · Monaco"] --> Edge["Express gateway"]
    Edge -->|REST| API["FastAPI core"]
    Edge <-->|WebSockets and REST| RT["Express + Yjs replicas"]
    API -->|Submission and outbox row| DB[("PostgreSQL + pgvector")]
    RT <-->|Members, edits, checkpoints| DB
    DB --> Relay["Outbox relay"]
    Relay --> Streams["Redis Streams"]
    Streams -->|judge| Workers["Python judge workers"]
    Streams -->|debug| AI["Diagnostic worker"]
    Workers -->|Verdicts| DB
    AI <-->|Patterns and reports| DB
    Workers --> Compiler["Internal compiler API"]
    AI --> Compiler
    API -->|Sample and custom runs| Compiler
    Compiler --> Box["Disposable Docker sandbox"]
    AI -->|Optional hints| Gemini["Google Gemini"]
    Workers -->|Verdict notification| Events["Redis Pub/Sub"]
    RT <-->|Room updates and notifications| Events
```

| Engineering question | Design choice | Implementation |
| --- | --- | --- |
| What if Redis is down when a user submits? | Commit the submission and its delivery record together in PostgreSQL. | [API](backend/api.py) · [Relay](backend/relay.py) |
| What if a worker crashes or gets the same job twice? | Reclaim abandoned work and check the attempt token before saving a result. | [Worker](backend/worker.py) |
| What if two users edit different lines simultaneously? | Merge incremental Yjs updates and store checkpoints for recovery. | [Editor binding](client/shared.js) · [Room service](realtime/server.js) |
| How does the AI know a program failed? | Run a generated input against the submission and a trusted reference, then compare outputs. | [Diagnostics](backend/diagnostics.py) · [Output checkers](backend/judge.py) |

## Distributed judging

**Run** executes sample cases or custom input and returns the result directly. **Submit** saves an immutable copy of the code and queues evaluation against the full test suite. A PostgreSQL trigger protects the submitted code and language, so later edits in a shared room cannot change what gets judged.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as FastAPI
    participant P as PostgreSQL
    participant R as Outbox relay
    participant S as Redis Streams
    participant W as Judge worker
    participant D as Docker sandbox
    C->>A: Submit Python source
    A->>P: Insert submission and outbox row in one transaction
    A-->>C: Submission ID and queued status
    R->>P: Lock available outbox rows
    R->>S: XADD job ID
    R->>P: Mark delivery sent
    S-->>W: XREADGROUP
    W->>P: Claim lease and attempt token
    loop Each test case
        W->>D: Execute through the compiler API
        D-->>W: Output and resource measurements
    end
    W->>P: Check token and commit final verdict
    W->>S: XACK
    C->>A: Refresh history after notification or reconnect
    A-->>C: Persisted verdict and per-case results
```

### Recovery and duplicate delivery

- **Redis outage.** The relay retries unsent outbox rows. It uses `FOR UPDATE SKIP LOCKED` to claim a batch and marks each row sent after `XADD` succeeds.
- **Worker crash.** Consumer groups track pending jobs. Another worker can use `XAUTOCLAIM` to recover abandoned work after the lease expires.
- **Duplicate delivery.** Delivery is at least once. Before committing, the worker locks the job row and checks that it still owns the current attempt. A completed job cannot acquire a second final verdict.
- **Missed notification.** Redis Pub/Sub tells connected clients when to refresh. A reconnecting client can always read the saved result from `GET /api/history`.

Job state and judging verdict are separate. A **Wrong Answer** or **Time Limit Exceeded** completes an evaluation. Infrastructure errors receive bounded retries with backoff. After three failed attempts, the worker records `infrastructure_failed` and the relay sends the job ID to the dead-letter stream.

### 🐳 Python execution sandbox

The [compiler service](backend/compiler.py) starts a fresh `python:3.11-slim` container for each test. The [runner](backend/runner.py) captures stdout, stderr, runtime and memory. The judge compares output outside the container and withholds private case details from the submission response.

| Boundary | Enforcement |
| --- | --- |
| Network and filesystem | Networking disabled, read-only root, 8 MiB non-executable temporary filesystem |
| Process privileges | Non-root user, dropped Linux capabilities, no privilege escalation |
| Resources | One CPU, 48-process limit, per-problem memory and execution limits |
| Cleanup | The compiler removes the container after each attempt, including failures |

> **Deployment boundary** — Only the internal compiler mounts the Docker socket. That socket grants extensive control over its host. The supplied Compose configuration is for trusted local development. Public judging requires a separately secured execution environment.

## AI debugging

### 🔍 A reproducible Two Sum failure

Imagine a program that stores each value in a hash map before looking up its complement. The first value can then match itself. The [reviewed example](backend/patterns.py) demonstrates the failure with just two numbers.

| Debug Lab field | Example |
| --- | --- |
| Generated array | `[4, 4]` |
| Target | `8` |
| Program output | `0 0` |
| One valid output | `0 1` |
| Verified fact | The program used index 0 twice. The problem requires two distinct positions. |
| First question to ask | When does the current index become available for a lookup? |

The [Two Sum checker](backend/judge.py) also accepts `1 0`. It verifies the indices and their sum, so a valid answer in a different order still passes.

### 🧠 How retrieval and execution work together

Debug Lab runs on a separate Redis Stream and worker. A user requests it for a saved **Wrong Answer** on a supported Python problem.

1. **Generate valid inputs.** Problem-specific generators try boundary cases and seeded random examples. The worker excludes existing judge inputs and validates candidates with a trusted reference function.
2. **Reproduce the mismatch.** The compiler runs the saved submission. The checker compares the result with the reference and tries smaller inputs that preserve the failure.
3. **Retrieve relevant patterns.** The worker hashes Python abstract syntax tree node counts into a 256-dimensional vector. PostgreSQL filters verified records by problem, language and verdict. pgvector ranks up to three candidates by cosine distance.
4. **Replay before using a hint.** The worker tests each retrieved example against the current submission. A pattern contributes context only when the program reproduces the stored incorrect output. Different bugs can produce the same output.
5. **Reveal progressive hints.** Gemini can use the verified example and replayed patterns to suggest three hints. Local prompts remain available without an API key. The report distinguishes execution evidence from possible explanations.

The worker checks a **15-execution budget and a 40-second search window** before each attempt. If it finds no mismatch, it reports an inconclusive search. The [pattern library](backend/patterns.py) uses curated examples. The [retrieval evaluation](backend/evaluation.py) measures ranking on labeled template variants.

## 🤝 Collaborative editing

Monaco binds to a shared `Y.Text` through `y-monaco`. Each browser sends incremental binary updates. Yjs merges concurrent changes, and its awareness protocol carries live cursor and selection information.

- **Across replicas**, Express broadcasts edits through Redis Pub/Sub. Periodic state-vector exchanges identify missing changes.
- **Across restarts**, PostgreSQL stores accepted updates under a room lock. The service creates a checkpoint every 50 stored edits and whenever the host saves a version.
- **Across disconnects**, a tab can reconnect and synchronize its pending edits. Reloading an offline tab can discard unsent work. Room chat is transient.
- **Access control** uses signed JWTs. FastAPI holds the signing key. Express verifies the signature, issuer, audience and expiry, then enforces host, editor and viewer permissions. A new invite grants editor access by default.

## 🗄️ Data model

```mermaid
erDiagram
    USERS ||--o{ SUBMISSIONS : writes
    PROBLEMS ||--o{ SUBMISSIONS : evaluates
    SUBMISSIONS ||--o{ DIAGNOSTICS : explains
    USERS ||--o{ COMMENTS : posts
    PROBLEMS ||--o{ COMMENTS : receives
    PROBLEMS ||--o{ ROOMS : hosts
    USERS ||--o{ MEMBERS : joins
    ROOMS ||--o{ MEMBERS : authorizes
    ROOMS ||--o{ EDITS : records
    ROOMS ||--o{ VERSIONS : preserves
```

The [base schema](db/schema.sql) stores test cases and per-case results in JSONB. The [V8 migration](db/v8.sql) adds the collaboration tables, immutable submission trigger, diagnostic reports, vector patterns and transactional outbox. An outbox ID identifies either a submission or a diagnostic job, depending on its kind.

## Quick start

Install **Git**, **Node.js 24**, **PowerShell 7** and **Docker Desktop** with Linux containers enabled. Use a PowerShell terminal.

```powershell
git clone --branch v8 https://github.com/b-harsha-v/Submittery-A-RAG-powered-Online-Code-Judge.git
cd Submittery-A-RAG-powered-Online-Code-Judge
./start.ps1
```

Open [Submittery on localhost](http://127.0.0.1:5175) and create an account. The [startup script](start.ps1) installs missing Node dependencies, builds the frontend if needed, prepares the Python execution image and starts the [Compose stack](compose.yaml).

**Try the full workflow**

1. Open **Debug lab → Two Sum**. Submit `print(0)` to get a deliberately incorrect verdict.
2. Select **Find a counterexample**. Compare the actual and expected outputs, then reveal the hints.
3. Start a room from the editor. Open the invitation in a second signed-in browser profile, edit different lines simultaneously, then save a checkpoint under **Room**.

<details>
<summary><strong>Configuration, local data and hosting</strong></summary>

On a fresh installation, the startup script creates a database password in `.env`. The initializer seeds the catalog and writes the generated admin password to `.local/admin-password`. Keep both files private. The repository contains no user accounts or submission history.

| Setting | Purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | PostgreSQL password used at first initialization |
| `WEB_PORT` / `DB_PORT` | Local ports, defaulting to `5175` / `5438` |
| `GEMINI_API_KEY` | Optional mentor, AI search and generated debugging hints |
| `GOOGLE_CLIENT_ID` | Optional Google sign-in. Register the exact web origin with Google. |
| `RESTRICTED=1` | Disable assistant endpoints after recreating the API service |

See [.env.example](.env.example). When enabled, Gemini can receive submitted code, problem context and diagnostic evidence. AI search sends the query and catalog metadata. The local PostgreSQL database is `submittery8` and the user is `submittery`.

Run `npm.cmd run build` after editing the frontend. Use `docker compose up -d --wait` to start an installed stack, `docker compose ps` to check health and `docker compose stop` to stop services. Removing database volumes destroys stored data.

For a one-time V7 import, run [db/migrate.py](db/migrate.py) against an empty V8 database before initialization. It reads the original V7 Docker database and rejects an occupied destination. Imported accounts retain their password hashes.

The optional [Render blueprint](render.yaml) and [preview image](docker/Render.Dockerfile) serve a single-instance web preview. The preview disables execution, submission and diagnostics. Its signing keys are ephemeral, so replacing the instance requires a fresh sign-in.

</details>

## 🧪 What the tests demonstrate

| Local experiment | Observed result |
| --- | --- |
| Stop Redis, submit code, restart Redis | The queued submission eventually completed. |
| Stop both judge workers during execution | A worker reclaimed the job and completed it on the second attempt. |
| Replay a completed job ID | The attempt count stayed unchanged. |
| Edit on two different realtime replicas | Clients converged after simultaneous, reordered and duplicate updates. |
| Restart both realtime replicas | The saved room document recovered. |
| Check the trusted diagnostic functions | All 52 existing cases across 15 supported problems passed. |

See the [verification report](tests/README.md) for the test environment, limitations and k6 results. The small k6 experiment measured catalog reads only.

<details>
<summary><strong>Run the isolated test stack</strong></summary>

Complete the local build first. The test project uses port `5188`, separate keys, separate data volumes and disabled external integrations. It shares the frontend build with the normal stack. Use Chrome for the browser test.

```powershell
./tests/up.ps1
node tests/integration.mjs
node tests/smoke.mjs
node tests/integration.mjs --recovery
node tests/integration.mjs --rooms
docker compose -p submittery8test exec -T api python -m backend.evaluation
Get-Content tests/load.js -Raw | docker run --rm -i --network submittery8test_default grafana/k6:latest run --quiet -
docker compose -p submittery8test stop
```

The recovery tests deliberately interrupt services in the test project. To check the reference functions and mentor fallback logic locally, use Python 3.11.

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
.venv/Scripts/python.exe -m tests.oracles
.venv/Scripts/python.exe -m unittest tests.test_mentor
```

</details>

## 📂 Repository guide

| Directory | Start here |
| --- | --- |
| [backend/](backend/) | FastAPI, asynchronous workers, sandbox management and AI diagnostics |
| [realtime/](realtime/) | Express gateway, room authorization, Yjs synchronization and discussions |
| [client/](client/) | React, JavaScript, Monaco, Tailwind and the diagnostic report UI |
| [db/](db/) | PostgreSQL schema, pgvector tables, seed catalog and migration script |
| [docker/](docker/) | Python, Node.js and Render container definitions |
| [tests/](tests/) | Browser, integration, recovery and load tests |

---

Built by **[B Harsha Vardhan](https://github.com/b-harsha-v)** · [V8 source](https://github.com/b-harsha-v/Submittery-A-RAG-powered-Online-Code-Judge/tree/v8)
