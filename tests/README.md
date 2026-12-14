# Local verification · Submittery V8

The deployed stack returned HTTP 200 at http://127.0.0.1:5175. All 11 long-running services passed their container health checks. The initializer completed. The isolated test stack on 5188 was stopped afterward.

| Area | Observed result |
|---|---|
| Migration | Database digests matched V7 users, problem data excluding replaced starter code and submissions excluding new V8 fields. V8 has 4 users, 45 problems, 141 test cases and 3 saved submissions. |
| Authentication and data | Signup, password login, admin CRUD, non-admin denial, hidden test filtering, threaded discussion and report ownership passed. |
| Judge | Python acceptance, wrong answer, syntax error, runtime error, time and memory limits passed. The current build accepts Python only. |
| Browser | Chrome selected the 15-problem Debug lab, submitted an incorrect Python program, displayed a counterexample and revealed another hint. A corrected Two Sum submission passed 4 of 4 cases. Two sessions synchronized code and chat. |
| Collaboration | Distinct server IDs confirmed cross-instance synchronization. Concurrent changes, reordered and duplicate updates, offline edit synchronization, host-only controls, denied viewer writes and saved document recovery passed. |
| Recovery | A job submitted while Redis was stopped completed after restart. Both workers were killed during a running job. The job completed on attempt 2. Replaying the completed ID did not increase its attempt count. |
| Reference checks | 15 trusted reference functions passed 52 existing tests. |
| Retrieval | 30 active example records. 15 of 15 labeled source-template variants retrieved the intended category first. The test uses near variants of the built-in examples and does not measure generalization. |
| k6 catalog check | 2 virtual users, 20 requests, 20 successful catalog checks, 44.01 ms mean, 88.39 ms p95. This small internal-network check does not estimate judge throughput or production capacity. |

The original restart test connected while the WebSocket services were still starting. The updated test waits for a successful authenticated room lookup. The room-only rerun passed after both services restarted. The outage and worker checks passed before that change.

## Remaining validation boundaries

- Live Google OAuth and Gemini responses were not exercised. Test containers disabled both integrations.
- Replaying a completed job tests deduplication. The tests did not inject a crash at the precise instant between committing a verdict and acknowledging the stream entry.
- No independent assessment of model hint quality, billing, long-duration load, public sandbox hardening or real-world retrieval precision was performed. Diagnostics cover Python Wrong Answer submissions on 15 curated problems. Minimization is bounded and does not guarantee the globally smallest input.
- The full suite used the separate test database. The live database was checked read-only after deployment to preserve the migrated records.
