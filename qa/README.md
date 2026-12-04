# Browser QA scripts

Repeatable headless-Chromium checks for Touchline Lab. They never touch your own browser profile: every test uses a fresh, isolated context.

## Setup (once)

    npm i --prefix .qa-tools playwright-core        # .qa-tools is git-ignored; the project dependencies are not changed
    npx --prefix .qa-tools playwright-core install chromium-headless-shell

`QA_CHROMIUM` can point at any Chromium headless shell. Without it the scripts look in the macOS Playwright cache (`~/Library/Caches/ms-playwright`).

Scripts that test the development app call `startDevApp()`, which starts one bounded Vite instance on a random local port and closes it in `finish()`, so a dev server on 5173 is never touched (set `QA_URL` to test a server you already run). Production scripts never start Vite: `qa/production-smoke.mjs` starts the built server itself, and stops it and checks that its port is free before finishing. Screenshots go to `docs/kiro-screenshots/` unless `QA_OUT` is set.

## Scripts

| Command | What it checks | Evidence type |
| --- | --- | --- |
| `npm run qa:pipeline` | Testing pipeline strip at 390 px and 1440 px: all stages visible and unclipped, no overflow, focus ring | Recorded example |
| `npm run qa:print` | Printed practice: every phase and instruction visible, readable contrast, folded sections open, PDF renders | Recorded example |
| `npm run qa:states` | Cancel generation/revision, case switching, keyboard drag, stale evidence after a drag, reload and JSON round trip, reduced motion, narrow layout | Recorded example and stored live cases; network timing is **scripted** (request interception), not live AI |
| `npm run qa:production` | Built production server: auth, CSP, key never in responses, and an explicit worker rerun judged from a trace of the worker (job start, progress, delivered completion, applied notice) with two negative controls (completion swallowed, job blocked) that must be rejected. Needs `npm run build && npm run build:server` first | Fake key |
| `npm run qa:context` | Emulates the Docker build stage without Docker: copies the project using exactly the patterns in `.dockerignore` into a clean directory, runs `npm ci`, `npm run build`, `npm run build:server`. Also checks 12 items, including that the Metrica data file and importer are absent from the built output, served 404, and the app and baseline still open. Proves the reduced build context still compiles (it caught a `.dockerignore` that would have broken the image build). Not Docker, not Alpine, not Node 22. `DOCKERIGNORE=<file>` tests another ignore file | Offline |
| `npm run package:release` | Builds `release/touchline-lab-context-*.tar.gz` from the `.dockerignore` file set, scans for key-like strings (negative controls verified), writes a `.sha256`. Rebuild after any edit | Offline |
| `node qa/remote-verify.mjs` | Checks a deployed URL (`--local` self-test). Also checks port 8080 is closed publicly (`PORT_CHECK`) and the direct IP is refused (`DIRECT_IP`); forged X-Forwarded-For, X-Real-IP and Forwarded headers are tested | Network |
| `npm run qa:remote -- <origin>` | Release verification of a deployed host, token-free: health, HTTP-to-HTTPS redirect, 401s, wrong credentials, foreign Origin and Host, the busy guard (a request that never sends its body holds the single model slot), a freshly observed worker run with CSP checks, and the throttle with forged `X-Forwarded-For` / `Fly-Client-IP` values. Needs `JUDGE_PASSWORD` (and `JUDGE_USER`). `--local` self-tests it against the built server; `--live` adds one live flow on a real host. Run only after the owner authorizes a release | `--local`: offline. Remote: not yet run |
| `npm run qa:deploy` | Deployment verification without Docker: clean directory with only production dependencies, the built server started as `npm start` would, memory measured by the test-only preload `qa/rss-probe.cjs`. Add `--live` for one live flow (intake, test run, brief) with the server-side key passed through `--env-file`, and a check that the server's token accounting equals the usage in the responses | Offline, or live with `--live` |
| `node qa/live-scenario.mjs <scenario-id>` | LIVE provider: generate and test an acceptance scenario, save the exported case (`TAG=-name` adds a suffix) | Live |
| `node qa/live-constrained-revision.mjs` | LIVE provider: typed rules from prose, then Revise & retest (`PROMPT`, `TAG` env) | Live |
| `node qa/coaching-output.mjs <case.json> <tag>` | LIVE provider: brief and practice from a saved case | Live |
| `node qa/live-input-cases.mjs` | LIVE provider: insufficient input and prose/board conflict | Live |

`qa/prod-server.mjs` starts and stops the built production server for the production scripts. `qa/worker-trace.mjs` is test-only instrumentation injected into the page (the app is not modified): it records worker jobs and messages and can swallow a completion or block a job start.

Offline diagnosis of an exported case (no browser, no provider):

    CASE_FILE=docs/evidence/kiro/<file>.json npx vitest run qa/diagnose-case.test.ts
    CASE_FILES=a.json,b.json npx vitest run qa/dead-time.test.ts
    CASE_FILE=<file> npx vitest run qa/inspect-revision.test.ts

These files (and `qa/explore-findings.test.ts`, set `EXPLORE=1`) are skipped by `npm test` unless the environment variable is set.

The live scripts use the server-side key through the app's own endpoints and cost a few cents per call. Exported cases are saved in `docs/evidence/kiro/`.

## Latency comparison (opt-in, never part of `npm test`)

| Command | What it does | Cost |
| --- | --- | --- |
| `BENCH=dry npx vitest run qa/latency-bench.test.ts` | The fixed matrix through the production request path with a stubbed provider replaying the recorded live case. Writes to a temporary directory (or `BENCH_OUT_DIR`). **No speed or quality claim** | None |
| `BENCH=live BENCH_RUN_ID=<new-id> BENCH_MAX_CALLS=<n> BENCH_MAX_TOKENS=<n> [BENCH_CELLS=live-original:intake] [BENCH_RESUME=1] npx vitest run qa/latency-bench.test.ts` | Paid. Key from `.env.local`, never printed. Run id and both limits are required. Evidence in `docs/evidence/kiro/bench/<run id>/`, never overwritten. Before every provider request (corrections too) the gate reserves its byte size plus `max_tokens` and sends nothing that could pass the token limit | Real tokens |
| `npx vitest run qa/bench-lib.test.ts qa/bench-budget.test.ts qa/bench-run.test.ts` | Verdict rules (with the reviewer's three probes), the hard budget, persistence, interruption and resume, all with a stubbed provider | None |
| `RELEASE_LABEL=<name> npm run package:release` | A candidate archive under its own name. An existing archive is never replaced | None |
| `npx vitest run qa/bench-matrix.test.ts qa/post-review.test.ts` | The v2 quality rules replayed on the saved results of `latency-intake-pair-1` (copies in `docs/kiro-handoff/review-evidence/`), and the after-review conclusion | None |
| `POST_REVIEW_DIR=docs/evidence/kiro/bench/<run> npx vitest run qa/post-review.test.ts` | Writes `<run>/post-review.json` from the saved cells and `reviews.json`, once. An existing file is never replaced and the run's original files are checked unchanged | None |
| `node qa/brief-facts.mjs` | Headless Chromium with scripted responses (not live AI): the brief page's program-stated facts with no AI reply, while waiting, after cancel, after an AI failure, with an AI reply, after a board edit, after switching case, at 390 px and in print emulation | None |
| `BRIEF_INPUT_COMPARE=<new file> npx vitest run qa/brief-input.test.ts` | Rebuilds the brief request of the frozen case and compares it with the saved old request (`docs/evidence/kiro/brief-input/before.prompt.txt`) with one inventory function. Never calls a model | None |
| `INSPECT_FROZEN=1 npx vitest run qa/inspect-frozen-evidence.test.ts` | Prints the frozen case's per-plan numbers, traces and step statuses | None |

