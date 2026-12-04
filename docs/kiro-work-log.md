# Kiro work log

Entries record work Kiro actually performed in this checkout. This public copy uses role descriptions for earlier development and independent AI review; original development records remain archived separately. Private archive path labels are generalized in this snapshot; unbundled records are archival references, while runnable fixtures are included under `docs/kiro-handoff/review-evidence/`. The inherited handoff baseline is not counted as Kiro work.

## 2026-11-25 — Task 5: original-input regression and typed revision constraints

Baseline before changes (run by Kiro): `npm test` 18 files / 189 tests passed; `npm run build` succeeded (existing >500 kB chunk advisory). Working tree already held uncommitted prototype changes; they were kept.

Changes
- `src/coach/constraints.ts` (new): `planConstraintViolations`, extracted from `buildCoachAnalysis` with identical behaviour.
- `src/coach/retest.ts` (new): `computeRevisionRetest` replays the revised plan under the exact original failing condition, freezes the strongest qualifying comparator (baseline or alternative) and applies the 0.12 predicate. Constraint breaches give `invalid`. `retestReproduces` re-simulates stored retests.
- `src/coach/contracts.ts`: `RevisionRetest`, optional `CaseRevision.retest` (old cases stay valid).
- `src/coach/case.ts`: `appendCandidate(..., counter?)` stores the retest on the new version only; scene, opponents and constraints are copied unchanged.
- `src/coach/storage.ts`: imports validate the retest shape, outcome consistency and, for the current engine, reproducibility.
- `server/plugin.ts`, `server/prompts.ts`, `src/ai/client.ts`, `src/coach/Workbench.tsx`: `CoachConstraint[]` is sent to `/api/ai/revise`, validated, included in the prompt, and checked on the returned plan; a violation triggers the existing single corrective retry.
- `src/coach/ui/TacticalTests.tsx`: `RetestResult` block in the selected report.

Tests added: `src/coach/retest.test.ts` (8), `server/revision.test.ts` (+4), `src/ai/client.test.ts` (+1), `TacticalTests.test.tsx` (+1).

Not done: no live model call was made, so constrained generation by the real provider is unverified. Engine semantics did not change, so `ENGINE_VERSION` is unchanged. Browser interaction for the retest block has not been checked yet.

## 2026-11-25 — Frontend refresh and integration (phases A–D, partial)

Inherited: the React/SVG prototype, executor, server and `.kiro` specs were prepared during the initial AI-assisted prototyping stage. Kiro added task 5 (above) and the frontend/integration changes below.

Fresh baseline before this phase (Kiro ran it): `npm test` 19 files / 203 tests passed, `npm run build` succeeded, existing >500 kB chunk advisory unchanged.

Layout rationale: one navigation system (the left rail, which now shows a check mark for each finished step) instead of a rail plus a second large stepper; one slim "next step" strip; pitch above the fold on the input screen; replay and failure explanation side by side on the test bench; active practice phase beside the setup pitch.

Changes
- First visit: `readView` now defaults to the situation input (was the player notebook). Explicit hashes and a saved view still win. The old assertion that a first visit opens the notebook was replaced; routing tests added.
- `WorkflowGuide.tsx`: removed the duplicate three-step bar, kept the next-action strip. Rail step numbers become check marks when `coachingProgress` says the step is done.
- Status notices are cleared when the view really changes (errors and running jobs are kept).
- `Explore.tsx`: replay and report are one `coach-bench` grid (replay first in the DOM, so it is also first on narrow screens). A replay with comparison tracks takes the full row. Summary and option cards are more compact. The Football × software testing pipeline stays visible.
- `RetestResult`: shows original / revised / frozen comparator figures for the same failing input, the three outcomes separately, and a collapsed "wider trade-off across the shared inputs" line taken from the shared batch.
- `Training.tsx`: the active phase panel sits under the session plan next to the setup pitch; its run instructions, end condition and reset are open by default.
- CSS only in `workflow.css`, `tactical-tests.css`, `practice.css`.

Checks run (Kiro, local, dev server on 127.0.0.1:5173, headless Chromium through playwright-core installed outside the repo)
- `npm test`: 19 files / 204 tests passed. `npm run build`: succeeded. `git diff --check`: clean.
- 1440 px and 390 px: no horizontal page overflow on the practice page; phase switching verified (phase 2 shown, phase 1 hidden).
- Live model, recorded example: one real `/api/ai/revise` call from the test bench. The model returned a new option (04), the shared inputs were rerun (288 batch runs, 72 shared inputs), and the retest reported `still-fails` (revised 0.00, original 0.00, frozen baseline 0.80). The revision did not fix the original input; the UI says so. The example's typed rules are four `fixed-start` rules plus notes, so this call did not exercise a live `avoid-action` or `stay-behind-ball` rejection. That rejection is covered only by unit tests.
- Live model, new scenario: the Chinese left-side prompt from `acceptance-scenarios.json` produced an English draft (left #11, hypothetical positions listed as assumptions), three options, 216 batch runs over 72 shared inputs, counterexamples on all three options.

Screenshots: `docs/kiro-screenshots/` (01 situation, 02 live left-side scene, 03 and 04 test bench at 1440/390, 05 live revision with retest, 06 practice).

Not done / unverified
- The browser tool cannot open localhost here, so interaction checks used scripted headless Chromium. No manual keyboard-drag, print-preview or reduced-motion pass was done in this phase.
- Not run live: central midfielder, prose-versus-board conflict, insufficient context, cancellation during a request, case switch during a request, stale evidence after a drag, reload and JSON round trip with the new UI. Those behaviours rely on the existing tests.
- Narrow screen (390 px): test bench stacks correctly, but the pipeline strip clips its last steps.
- No deployment work was started. Static `dist` does not host the model endpoints.

## 2026-11-26 — Acceptance, decision quality, typed-constraint path, deployment preparation

Attribution: the prototype and specifications were inherited; the 2026-11-26 review (`docs/kiro-handoff/REVIEW_2026-11-26.md`) was independent AI review, not additional Kiro implementation. Everything below was done by Kiro in this checkout. The review's own test run is not counted here.

### Status

| Area | Status |
| --- | --- |
| A-C frontend implementation (earlier milestone) | Implemented. Two defects found and fixed in this pass: narrow-screen pipeline clipping, and print output that lost every practice phase. |
| A-D acceptance | Complete for the rows in `qa/`; see the table below for what was live, scripted or not run. |
| Deployment | **Prepared, not deployed.** Configuration and plan in `docs/DEPLOYMENT_PLAN.md`. The Docker image was not built (daemon not running). |

State at this milestone (Kiro-run): `npm test` 20 files passed + 3 on-demand diagnostic files skipped, 222 tests passed, 3 skipped. `npm run build` and `npm run build:server` succeeded; the existing >500 kB front-end chunk advisory remains. `git diff --check` clean. No separate pre-change baseline was run in this pass; the last baseline Kiro ran was 204 passed at the end of the previous milestone.

### Diagnosis of poor generated programs (engine behaved as documented; no executor bug found)

Method: `qa/diagnose-case.test.ts` and `qa/dead-time.test.ts` on exported cases (fixed input: first opponent, reaction 0, pace 1, pass error 0, seed 5).

- **Recorded right-wing example, active revision** (`public/data/player-development-example.json`, early-prototype data, left unchanged). Option 1 "Low cross to the near-post zone": 43 shots, 29 turnovers of 72. Its failures all happen at step `p1s5` (#7 pass to #9, released 3.0 s) intercepted by away #3 at 3.8 s. Against the opponent program where #3 holds and #2 marks #9 it made 23 shots in 24; against the two programs in which #3 marks #9, 27 of 47 passes were intercepted, and a defender was within 1 m of the pass line at release in all of those runs (the nearest-defender distance did not separate the successful runs from the intercepted ones, so timing matters too). Option 2 "Pass back and overlap": step `p2s5` (#10 pass to #2) waits 2.1 s after #10 received at 1.5 s (`start` 3.6 s), the pass is intercepted at 3.6 s by away #6. Option 3 "Inside cut": step `p3s2` carries #7 from (84,55) toward (91,48) past away #5 at (87,51), 0.7 m from the line; tackled at 1.3 s. The option title says "only if the lane is open" but its stored program has `always` guards, so the program does not implement its title.
- **Live central midfielder, before prompt change** (`central-midfielder-live-2026-11-26-v1-before-prompt-change.json`): options 1 and 2 lost the ball in 72/72; option 3 retained 41, lost 31. Option 2 passes #6 to #4 at t=0 straight through away #7, who stands 0.19 m from the line (intercepted 0.2 s). Option 1 carries 1.9 s, then waits for a pass whose `start` is 3.6 s; the press tackles at 2.2 s. Option 3 receives at 0.4 s, waits 1.2 s, then holds the ball until 3.6 s; the press tackles at 2.3 s.
- **Cause:** generated program timing and geometry, not the executor. In 5 of 9 plans across the three case files a step with `after` was given a `start` 0.6-2.1 s later than its dependency finished. All five lost the ball in the fixed-input run, four of them during or just after that wait. Measured with `qa/dead-time.test.ts`; the sample is small and two of the three files are older than this pass.
- **Prompt change** (`server/prompts.ts`, scenario-independent): states that `after` makes a step eligible at once, that copying the dependency's `end` into `start` makes the player wait while a presser closes, and that a pass line within about 1 m of an opponent can be intercepted. Pinned executor semantics with a contract test in `src/ai/execution.test.ts`.
- **Re-generation, one attempt, same scenario** (`...-v2-after-prompt-change.json`): no step waits more than 0.5 s. Option 1 retained 70/72, option 2 retained 42/72 and lost 30, option 3 retained 72/72 with no counterexample in the bounded search. One before/after pair is not evidence that the prompt caused the change; the v1 file is kept beside it.
- **Still observed in later live cases:** `constrained-central` (all three options lose the ball in 72/72: options 2 and 3 end in a `hold` under a closing press, tackled at 3.9 s and 5.0 s; option 1's second pass is intercepted 0.9 m from the marker) and `constrained-winger` (options 1 and 3 fail 72/72 with `carry`, then `hold` to 5 s or 6 s, then `pass`, so the carrier stands until the hold ends). The prompt already warns about holds that block a following pass and the model still produced them. No validation rule was added because stored cases that use this shape must still import; this is the recommended next generation fix.

### Coaching explanation supported by traces (live case `central-midfielder-live-2026-11-26-v2-after-prompt-change`, brief and practice generated live from it)

#6 is pressed from his right shoulder by away #6. Releasing straight to #8 (option 3) held the ball in all 72 shared inputs and no counterexample was found within 128 generated inputs. Bouncing to #4 first (option 1) also held in 70 of 72; its counterexample (opponent program "press and cover", pass error 0.07 m) is #4's pass to #8 released at 0.5 s and intercepted by away #6 at 0.9 s, where option 3 retains under the same input (utility 0.80 vs 0.00). Turning away (option 2) loses the ball when the carry lasts 2.3 s and the presser tackles at 2.5 s (30 of 72). So the cue to train is to release before the press closes, and to prefer the direct lane when away #6 can reach the second pass. The model is uncalibrated and the retained counts include plans that end by holding the ball; this is not a claim about real matches. The generated brief (verdict `conditional`) and practice cite the counterexample and worst-run traces, keep 6 outfield / 0 goalkeepers / 12 minutes, and variations link evidence IDs.

All-failed case (`constrained-central`): the generated brief returned verdict `insufficient-evidence` and named the failure mode (traces end with a hold), as the spec requires.

### Code changes in this pass

- `src/coach/ui/tactical-tests.css`: pipeline strip is a 2x2 grid under 736 px (the old negative bottom margin clipped the wrapped row).
- `src/coach/ui/practice.css`: print styles for the phases that moved into the schedule column, white background, hidden schedule heading.
- `src/coach/ui/TacticalTests.tsx`, `Explore.tsx`: an option that produced no shot and kept no possession in any shared input is labelled "Failed every shared test" instead of "No counterexample found" (the counterexample search compares with a successful run and has none), plus a bench notice that this is insufficient evidence. Regression test added.
- `src/coach/ui/workflow.ts`, `Explore.tsx`, `Workbench.tsx`: a version that stores a retest opens on its revised option so the original-input result is visible after import or reload.
- `server/plugin.ts`, `src/ai/program.ts`: a revision may not repeat another existing option's actions (`planStructure`), found when a live "revision" duplicated option 2 and its retest reported "passes". It still may retime the plan it revises. Server-only, so stored cases import unchanged.
- `server/prompts.ts`: scheduling guidance above.
- Deployment: `server/limits.ts`, `server/production.ts`, `server/requests.ts` (`validateAllowedOrigin`), `Dockerfile`, `.dockerignore`, `.env.example`, `package.json` scripts, `vite.config.ts` (`copyPublicDir` off for the server bundle), `docs/DEPLOYMENT_PLAN.md`.
- New tests: route-level typed-constraint tests in `server/server.test.ts` (provider stubbed at `fetch`, not live), `server/production.test.ts`, executor contract test, selection-default test, planStructure test.

### Typed constraints through the whole revision route

- **Scripted/stubbed (deterministic, proves rejection):** a structurally valid revision that breaks `avoid-action` is corrected once and the compliant answer is returned (rules appear in the first provider prompt and the violation in the second); a `stay-behind-ball` rule that the starting scene satisfies (goalkeeper behind the ball) and the output breaks twice returns 400 with no revision and exactly two provider calls; the same revision is accepted when the rule is absent; malformed or unknown-player constraints return 400 with zero provider calls.
- **Live:** `constrained-winger` case. The model produced typed rules `avoid-action #9 carry` and `stay-behind-ball #2` from prose. Revise & retest returned a plan (17 s) that violates neither rule. The retest said `passes-original-check` (revised 0.37, frozen alternative 0.37), but the plan is the existing option 2 with different timing, which is what the new duplicate check prevents. Tactical status: not an independent fix of the original idea.
- The earlier live revision (right-wing example, `still-fails`) is preserved as reported; its exported case was not saved, so it was not re-diagnosed.

### Browser and state acceptance (`qa/`, headless Chromium, fresh isolated context per test)

| Row | Result | Evidence type |
| --- | --- | --- |
| Central midfielder | Pass: three executable programs, rules preserved, brief + practice generated | Live provider |
| Insufficient input | Pass: three questions, no scene, thread survives reload | Live provider |
| Prose/board conflict | Pass: asks which player has the ball, #7 and (78, 56) retained, no case created | Live provider |
| Cancel generation / revision | Pass: busy ends, late reply creates no case, revision, retest or input loss | Scripted responses (control run proves the stub is accepted when not cancelled) |
| Switch cases during a request | Pass: selector, New analysis and Import disabled while busy; after cancel and switch the late reply touches neither case | Scripted responses |
| Drag after testing | Pass: four manual revisions, original coordinates intact, new version needs refresh and has no evidence; bench, brief and practice do not present old results as current | Recorded example |
| Reload and JSON round trip | Pass: lineage, constraints, scene and retest equal the file after reload, export and import in a fresh context | Stored live case |
| Keyboard drag | Pass: focus ring, arrow keys move 1 m, stored ball equals the carrier | Recorded example |
| Print | Pass after a fix: all three phases, cues, instructions, reset and the diagram print readable (contrast 7.9:1 minimum), folded sections open, 5 A4 pages. Checked as print-media emulation at A4 width plus `page.pdf()`; **not** a manual print-preview inspection | Recorded example |
| Reduced motion | Pass: entrance animation and button transitions off; replay play and scrubber still work | Recorded example |
| Narrow layout (390 px) | Pass: all four pipeline stages visible, primary controls reachable and uncovered, no page overflow on the three screens | Recorded example |
| Production server | Pass: sign-in, recorded example, worker test run under the CSP with no violations, key absent from responses | Built server, fake key |

Scripts: `npm run qa:pipeline` (14 checks), `qa:print` (17), `qa:states` (45), `qa:production` (11, needs `npm run build` and `npm run build:server` first); live: `qa/live-scenario.mjs`, `qa/live-constrained-revision.mjs`, `qa/coaching-output.mjs`, `qa/live-input-cases.mjs` (11). Offline diagnosis: `qa/diagnose-case.test.ts`, `qa/dead-time.test.ts`, `qa/inspect-revision.test.ts` (set `CASE_FILE` or `CASE_FILES`). Setup in `qa/README.md`. Each script starts its own Vite instance on a random port; the shell tool refused to start a long-running dev server, so no server was left running and port 5173 was not touched. Evidence cases are in `docs/evidence/kiro/`; screenshots in `docs/kiro-screenshots/` (07-12 and `live-*` are from this pass; 01-06 are from the earlier pass, and 05 shows the earlier paragraph-style retest block, kept for provenance; the current three-figure block is 08 and 12).

### Not done / limits

- No manual keyboard-and-mouse session, no real print dialog, no screen reader check.
- Pointer dragging was not exercised; keyboard movement was.
- The Docker image, any cloud host, TLS behind a proxy and load were not tested. Server memory was not measured.
- Live provider calls were bounded: four scenario generations (central v1, central v2, constrained central, constrained winger), one revision, two briefs and two practices, and the two input checks run twice. About a cent or two per call by the cost table in the deployment plan; usage is recorded in the exported cases.
- The `hold`-then-ball-action pattern remains in live output. A generation-time check is the recommended next step.
- Engine semantics were not changed, so `ENGINE_VERSION` is unchanged.

To exercise the flow: `npm run dev`, open `http://127.0.0.1:5173/`, "Try a complete example", Test the options, Replay failing test, Revise & retest, Build a practice. A live run needs `DEEPSEEK_API_KEY` in `.env.local`.

## 2026-11-28 — Pre-deployment fixes: provider accounting, generation-time execution check, production QA

Attribution: the three findings below come from the independent AI review `docs/kiro-handoff/REVIEW_2026-11-28.md`; the review's own reruns are not counted here. Everything in "Changes" and "Checks" was done and run by Kiro in this checkout. Provenance of earlier saved cases is unchanged.

### Status

| Area | Status |
| --- | --- |
| A. Provider-use accounting and budget claim | Fixed and tested. The token setting is a **soft per-process threshold**, documented as such. |
| B. Generation-time execution check | Implemented on every path where a model-authored program enters the app; stored cases untouched. Rejection path verified with a stubbed provider only; the one live generation did not trigger it. |
| C. Production worker-rerun QA | Rewritten from a worker trace with two negative controls; lifecycle explicit. |
| Deployment verification | Memory, runtime-stage layout and one live flow through the production server done. **Docker image not built** (daemon not running). Nothing deployed or published. |

Final state, run by Kiro after the last code change: `npm test` 22 files passed + 4 on-demand diagnostic files skipped (`qa/diagnose-case`, `qa/dead-time`, `qa/inspect-revision`, `qa/explore-findings`), 255 tests passed, 4 skipped. `npm run build` and `npm run build:server` succeeded (the front-end chunk-size advisory remains). `git diff --check` clean. `node qa/production-smoke.mjs` 19/19. The production test's loopback listener ran normally in this environment, so no assertion was skipped for a permission reason.

### A. Accounting (`server/deepseek.ts`, `limits.ts`, `plugin.ts`, `production.ts`)

- Reproduced the review's finding as a route-level regression (`server/accounting.test.ts`, provider stubbed at `fetch`, no key): two invalid responses of 100 input + 60 output tokens each fail the request and are charged 320. To confirm the test is meaningful I temporarily restored the old behaviour (charge only after validation succeeds): 5 of the 14 tests then in the file fail (a 15th, for the log line, was added afterwards). The fix passes all 15.
- Each provider response is charged exactly once, immediately on arrival, before application validation. Covered: first-attempt success, invalid then valid (metadata total 250/150 input/output, limiter 400, no double charge), invalid then invalid (320), a known first receipt then a transport failure (160 charged, second request flagged and estimated).
- Missing, partial and lost receipts: input and output counts are the receipt; cached and reasoning breakdowns default to 0 when absent (can only overstate cost). A request that was sent without a usable receipt (timeout, client disconnect, network loss, unreadable envelope, missing usage) is counted in `unreceiptedCalls` and charged an upper-bound estimate (request bytes + 16,384). Provider HTTP refusals are not billed and not estimated; a request cancelled before sending is not counted. Response metadata states a total only when every attempt reported usage.
- Budget contract: soft threshold. Admission is checked before every provider request, so a correction cannot bypass it: when the first answer uses up the allowance the retry is refused with 429, the client's case is unchanged and the first usage stays recorded. Test: 190 recorded against 200, one admitted request reporting 160 reaches 350, the next request gets 429. Overshoot is at most one provider call. Counters reset on restart; no persistent or provider-side budget exists in this process.
- Throttling and paid work are separate counters. `RATE_LIMIT_PER_MINUTE` counts authenticated model-endpoint requests, including ones refused for a bad prompt or the busy guard. `DAILY_PROVIDER_CALL_CAP` counts provider requests (corrections included). `DAILY_TOKEN_THRESHOLD` is the soft token threshold. These replace `DAILY_MODEL_CALL_CAP` and `DAILY_MODEL_TOKEN_CAP` (a rename, not deployed anywhere). Tests assert a no-provider rejection is a request, not a provider call.
- New counts-only log line per provider request (tokens or an unreceipted flag, plus running totals; no prompts, outputs or keys).
- Official DeepSeek pricing page re-read on 2026-11-28, unchanged from 2026-11-26. `docs/DEPLOYMENT_PLAN.md` and `.env.example` rewritten to the implemented guarantees. The worst-case overshoot of one extra call is about $0.18 by the loose byte bound; recorded calls cost at most about $0.03.

### B. Generation-time execution check (`src/ai/diagnostics.ts`)

- Method: an unopposed dry run with the existing executor. A throwaway copy of the scene parks every away player on the far goal line, holding; the stored scene and opponent programs are untouched. Reuses `StepExecution` blockers, no new persistence.
- Concrete defect selected from the saved cases: **a move or carry whose time window is shorter than the run, so the steps that depend on it never run.** Present in the recorded example (both stored versions: for example `inside-cut-if-open` step `p3s2`, carry 0.9-2.8 s, takes 3 later steps with it) and in `public/data/ai-example.json`. Absent in every live case from the central v2 case onward.
- Classification: `impossible` = a step that neither completed nor was skipped by a guard, and that has dependents or is a pass or shot (only the first defect of a chain is reported). `risk` = a run that stops short with nothing depending on it, a hold with the ball that a later step depends on (`carrier-wait`), and a ball action scheduled more than 1 s after its dependency completed (`scheduled-wait`). Guard-skipped branches, branch-skipped dependents, possession gained and episode end are valid. `hold` is not banned and no sample score is used.
- Where it runs (after structural validation, using the existing single correction): `/api/ai/generate`, `/api/ai/coach/intake` (a clarification with no session skips it), `/api/ai/coach/discuss` for the plans in the returned patch (a program refresh lists every plan, so each is re-checked at the new positions), and `/api/ai/revise`. Not run in `parseSession`, storage or import.
- Display: the option-details disclosure on the test bench now shows "Dry run with no defenders" for any stored program, computed on the fly, worded differently for "Cannot execute as written" and "Waits with the ball".
- Tests: 9 in `src/ai/diagnostics.test.ts` (broken run window with a dependent, unreachable pass, deliberate hold, guard-skipped branch, cut-short run as risk, scheduled wait, no mutation of the session or engine results, recorded example still parses, imports and replays with 216 runs and identical counts). Disabling the detector fails 4 of them. 6 route-level tests in `server/server.test.ts` (generate corrected once, generate bounded at two provider calls, deliberate hold and guard accepted first time, revise, intake clarification bypass plus corrected draft, program refresh), provider stubbed. 1 UI test. One existing test in `server/development.test.ts` stubbed a model reply that kept a broken program; it now returns the repaired program, because that reply would be refused now.
- Exploration of every saved session: `EXPLORE=1 npx vitest run qa/explore-findings.test.ts`. Contract findings appear only in older stored cases; carrier waits appear in the central v1 case (holds 2.0 s and 3.3 s) and the constrained-winger case (holds 3.1 s and 3.2 s).
- **Bounded live check, one generation** (`qa/live-scenario.mjs do-not-force-the-preference`, saved as `docs/evidence/kiro/do-not-force-the-preference-live-2026-11-28-gen-check.json`): the provider answered once (1 request, 4,073 input and 12,698 output tokens, 69 s), so the correction path was not triggered. The dry run found nothing in any of the three programs (no cut-short runs, holds or scheduled waits). Result of the tests: option 1 produced a shot in 72/72 with no counterexample found in the bounded search; options 2 and 3 failed (69 and 48 turnovers). Option 2's shot is guarded by `lane_open` and has no alternative step, so the carrier stands after the carry until tackled at 3.6 s; that is a valid guarded branch and is not flagged. This is not a before/after comparison: the earlier winger case used a different prompt (with typed rules) and holds in two of three options, and one generation cannot show that the check or the prompt caused the difference.

### C. Production QA (`qa/production-smoke.mjs`, `qa/worker-trace.mjs`, `qa/lib.mjs`)

- The old assertion waited for the already-displayed `216` and then passed a literal `true`. It is replaced by a trace injected with `page.addInitScript` (the app is not modified): the run must start exactly one new worker job after the click, the worker must report progress and its completion must be delivered, the page must show the finished notice only afterwards, and the busy state must end. Identical numbers are not used as evidence.
- Negative controls, each in its own fresh context: (1) the completion is swallowed after the job ran, (2) the job start is blocked. In both the verdict is rejected while the stale count is still on screen, which shows the old check would have passed. Both controls are recorded as passing checks.
- Lifecycle: the helper no longer starts Vite at import. Dev-app scripts call `startDevApp()`; the production script spawns the built server itself, and at the end stops it, checks the exit code and checks that its port is released. Rerun with the new lifecycle: `qa/pipeline` 14/14, `qa/print` 17/17, `qa/state-matrix` 45/45, `qa/production-smoke` 19/19.
- Screenshots (new, this pass): `13-production-rerun-applied.png`, `14-production-rerun-control-completion-swallowed.png`, `15-production-live-flow-brief.png`. Earlier captures (01-12, `live-*`) keep their original provenance.

### Deployment verification (`qa/deploy-verify.mjs`, `qa/rss-probe.cjs`)

- A clean directory with only `package.json`, the lockfile, `dist/`, `dist-server/` and `npm ci --omit=dev` (61 MB node_modules), started as `npm start` would. Healthy 110 ms after launch. `ps` is blocked in this sandbox, so memory is read by the server itself through a test-only preload.
- One live flow (`--live`, key passed with `--env-file`, never read or printed by the script): situation 96 s, tests in the browser, brief 72 s. Server accounting equalled the usage in the responses exactly: 35,239 tokens over 2 provider requests, 0 unreceipted. About $0.014 off-peak or $0.028 peak at the dated rates. Resident memory: 29 MB at start, 88 MB after serving the app, 99 MB after the brief. One session; no concurrency or load.
- Docker: the CLI is present, the daemon is not running and the Colima profile is stopped. I did not start a VM. The image is unbuilt and untested; commands for the owner are in `docs/DEPLOYMENT_PLAN.md`.

### Open

- Docker image build and run; any cloud host, TLS, proxy header handling, scale-to-zero, concurrency and sustained load.
- The correction path for fresh model output has not been exercised by a live provider; a recurring pattern to watch is a guarded branch with no fallback and a carrier idle under pressure.
- Counters are in memory and the provider-side balance behaviour at zero is unverified; a persistent or provider-side budget is a separate decision.
- Hosting, paid resources, password distribution, licence and repository publication, and whether the evidence cases may be public remain the owner's choices. Nothing was published.

## 2026-11-28 (later) — Diagnostics correction and judge-demo release preparation

Attribution: the finding below is from the independent AI review `docs/kiro-handoff/RELEASE_REVIEW_2026-11-28.md` and its evidence file `docs/kiro-handoff/review-evidence/2026-11-28-diagnostic-false-rejection.json`; the review's own reruns are not counted here. The judge-demo proposal came from the independent AI review (`docs/kiro-handoff/JUDGE_DEMO_PLAN.md`); the owner chose the scope and a monthly spending target under $10. Everything under "Changes" and "Checks" was done and run by Kiro. No cloud action of any kind was taken.

### Status

| Area | Status |
| --- | --- |
| Diagnostics false rejection (review P2) | Fixed and tested. Admission is now decided only by a proof, not by a simulation in a changed scene. |
| Judge-demo preparation | `fly.toml` template, Dockerfile/context fix, server timeout and shutdown changes, runbook, dated estimate, release verification script: prepared. **Nothing created, deployed or published.** |
| Container image | **Not built.** Docker daemon and the Colima profile are stopped; I did not start the 8 GiB VM. The Dockerfile's first real test is a remote build on Fly's builder (runbook step 3). |
| Fly account, region quote, shared IPv4, redirect, health check, `idle_timeout` on a long call, proxy headers | Pending: they need the real platform. |

State at this milestone (Kiro-run, after the last code change): `npm test` 22 files passed + 4 on-demand diagnostic files skipped; 271 tests passed, 4 skipped (255 before this work). `npm run build` and `npm run build:server` succeeded (front-end chunk-size advisory unchanged). `git diff --check` clean. `node qa/production-smoke.mjs` 19/19, `node qa/context-build.mjs` 6/6, `node qa/remote-verify.mjs --local` 18/18 (one check skipped by design), `node qa/deploy-verify.mjs` 4/4.

### The false rejection, before and after (the two recorded review cases, used unmodified)

I wrote the regression tests first, against the unchanged code, with the review's exact inputs. Each asserts (a) the original executor completes every step and keeps possession, (b) `assertExecutable` does not throw, (c) the route accepts the candidate on the first provider answer.

| Case | Original scene | Generation gate before | Generation gate after |
| --- | --- | --- | --- |
| `guard-changed-by-parking`: pressure-triggered pass plus a separately scheduled receiving pass | both passes complete, possession retained | `impossible`, `assertExecutable` throws, a corrective provider call is made; the route test failed with HTTP 400 | admitted, 0 corrections, HTTP 200, 1 provider request (`meta.usage.requests` = 1). The test scene shows one **risk**: "In a test scene in which every opponent is moved to the far goal line and holds (proximity cues, passing lanes and the offside line therefore differ from yours): Step "received-release" ... needs the ball ... That scene is not yours, so this may not happen in your situation" |
| `offside-line-changed-by-parking`: onside pass near the goal line | pass completes, possession retained | `impossible` (offside), same rejection | admitted the same way; one **risk** naming the changed offside line |

Before-state evidence: 4 failures (2 gate tests, 2 route tests) with the unchanged code.

### Changes

- **Root cause.** `unopposedSession` moved the away team to x=104.5, so one rollout in that scene was treated as proof for every scene. A defect can only be called impossible if it holds whatever the opponents do.
- **`src/ai/diagnostics.ts`.** Hard rejection (`impossible`) now comes from a proof computed from the program and the engine's own movement rules, not from a rollout: a move or carry with no cue (`always`) and at least one dependent step, whose target cannot be reached by the end of its window even in the engine's best case. The best case is a straight line, no braking, full acceleration from the initial speed up to the top speed (7.2 m/s, 5 m/s for a goalkeeper, 4.65 m/s², arrival within 0.19 m), computed tick by tick with the engine's discrete update, measured from time zero, with one tick of margin. Opponents, guards and other steps cannot make a player faster, so it is sound. Everything the parked-defender run finds is now a `risk` named "Blocked in the test scene" with the changed scene described in the message; the parked run also feeds the carrier-wait and scheduled-wait risks, which now name the scene too. A proven unreachable run with a cue, or with nothing depending on it, is a proven `risk`. `assertExecutable` no longer runs a simulation. The prose "even with no defenders on the pitch" is gone. `unopposedRun` is renamed `parkedDefendersRun`.
- **Soundness tests.** A fast-check property (300 runs per case, fixed seed) shows the real engine never arrives sooner than the bound, for an off-ball move and for the carrier, over random starts, targets and initial velocities. A pin test ties the constants to the engine. Weakening or strengthening the constants fails them (checked by mutation).
- **Genuine defect still caught.** The 60 m carry in a 1 s window with a dependent pass is rejected with a message giving the distance and the minimum time, the route still makes exactly one correction and no more (generate, revise, intake, program refresh tests unchanged and passing). Disabling the proof fails 8 tests (checked by mutation).
- **A narrower proof than before, and what that costs.** The previous gate also rejected passes the dry run could not complete, plans where a player lacks the ball, and the recorded development example's own carries. None of those is provable from one changed scene, so they now appear as risks in the option-details disclosure and are not corrected automatically. One concrete result: the recorded example's `inside-cut-if-open` carry (84,55 to 91,48 in a 0.9-2.6 s window) is only a risk, because the engine's braking, which the lower bound ignores, is what makes it fail. `public/data/ai-example.json` still contains one proven defect (`b1_2_move`: 19.5 m in 2.8 s) and is now the stored case used to show that such a case still imports and replays unchanged. Not covered: a pass to a receiver who can never reach the aim, and a player who can never have the ball; both would need their own proofs.
- **UI** (`src/coach/ui/Explore.tsx`): the heading is "Execution check"; a proven error says "Cannot execute as written ... whatever the opponents do"; observations say "Blocked in the test scene" or "Waits with the ball". The empty text says it says nothing about your defenders. UI tests updated. The `lane_open` shot with no fallback remains a documented gap, not changed.
- **Reverted a previous edit.** I had changed `server/development.test.ts` so its stubbed model reply returned a repaired program, because the old gate would have refused the broken one. The no-ball program is no longer provably impossible, so the original test is restored.
- **Server (`server/production.ts`).** `keepAliveTimeout` 75 s and `headersTimeout` 80 s (Node's default 5 s keep-alive can collide with a proxy that reuses a connection); `server.timeout` stays 0, so responses are never cut by the server. New `drainAndExit`: on SIGTERM/SIGINT stop accepting, close idle connections (swept every 200 ms, because a connection that finishes during the drain turns idle and would otherwise hold the process until the grace ends), wait for running requests up to `SHUTDOWN_GRACE_MS` (default 190 s, was a fixed 10 s), then exit. A test found the idle-connection hold-up before it shipped. `loadConfig` refuses an `ALLOWED_ORIGINS` that still contains `REPLACE`.
- **`fly.toml` (new template).** One `shared-cpu-1x` 512 MB Machine, region `iad` (provisional), port 8080, `force_https`, `idle_timeout = 600`, health check `/healthz`, auto-stop and auto-start both off with `min_machines_running = 1`, `kill_signal = SIGTERM`, `kill_timeout = 200`, the three proposed limits, `TRUST_PROXY = 0`, `BASIC_AUTH_USER = judge`, secrets only through `fly secrets`. Two `REPLACE` placeholders (app name and origin) keep it from being deployed unedited. Fly settings were read from docs.fly.io on 2026-11-28. A test checks the file against the server's own configuration loader (placeholders refused, values load as proposed, no secrets in the file, `kill_timeout` above the drain time and at most 300 s).
- **`.dockerignore` fixed.** It excluded all of `docs/`, but `tsc -b` compiles the test files, and two now import the review evidence, so the image build would have failed on type errors. Reproduced with the new `qa/context-build.mjs` against the old ignore file (fails with implicit-any errors), then fixed by excluding only the heavy subfolders. The same script passes on the new file (199 files, 6.0 MB).
- **`qa/remote-verify.mjs` (new).** A token-free release check described in `qa/README.md`. Its busy-guard check holds the single model slot with a request that never sends its body, which costs nothing; this also showed that any signed-in user can hold that slot for up to the 200 s request timeout (documented as a limitation). `--local` runs it against the built server: 18 checks pass, the redirect check is skipped because it needs the real proxy.
- **Docs.** `docs/DEPLOYMENT_PLAN.md`: judge-demo section, settings table with reasons, dated estimate, release runbook with the exact commands, stop and removal commands, what is checked locally and what is pending. `docs/RELEASE_MANIFEST_PROPOSAL.md`: license, third-party and evidence proposal (nothing applied). `.env.example` has the new variable.

### Estimate and settings the owner will be asked to approve

- Hosting: $3.69 (30 days) to $3.81 (31 days) for the 512 MB Machine in `iad`; shared IPv4 and IPv6 free; outbound data about $0.02; builds and registry free at present (Fly says that may change with notice). Model: $0.85 to $1.70 for 30 recorded-size sessions; if the daily threshold is reached every day, $1.6 (off-peak) to $3.1 (peak) a month by the measured token mix, with an absolute arithmetic bound of $4.83 that restarts also defeat. Expected total about $4.7 to $5.6. These come from the pages read on 2026-11-28; nothing enforces them.
- Limits: `RATE_LIMIT_PER_MINUTE=6`, `DAILY_PROVIDER_CALL_CAP=12`, `DAILY_TOKEN_THRESHOLD=100000`, soft, in memory, reset by restart, redeploy or a secret change.

### Known gaps carried forward

- Image unbuilt; the platform checks above are pending; whether `idle_timeout = 600` really keeps a 90-180 s silent response open on Fly is unverified (a community report of ~30 s resets on some hops exists; this app sends one non-streamed response).
- Provider behaviour at a zero balance is unverified. Metrica sample-data license terms could not be verified (flagged in the manifest). Provider output terms were not checked.
- The `lane_open` shot with no fallback is still not flagged, by agreement. Passes to unreachable receivers and players who never get the ball are observations, not proofs.
- No live provider call was made in this pass, by design: the deterministic regressions use the provider stub.

## 2026-11-29 Kiro: goalkeeper bound, wording, Metrica omission, self-hosted preparation

Independent AI review evidence: `docs/kiro-handoff/review-evidence/2026-11-28-goalkeeper-bound.json` and the self-hosted plan. Nothing was deployed, uploaded, built into an image or published.

- Goalkeeper bound: the movement-window proof used 5 m/s for goalkeepers (outfield players already used 7.2), but the engine lets a goalkeeper move at 6 m/s (`KEEPER_SPEED`). The bound is now `topSpeed(role)` (goalkeeper 6, others 7.2, the maximum over possession states). The exact review case is admitted with one provider call. The 60 m / 1 s window is still rejected. Added properties (seeds 20261128/20261129) and a measured-speed pin. Setting the goalkeeper bound back to 5 makes 4 tests fail.
- Wording: shutdown is bounded, not lossless (grace 190 s covers one 180 s attempt, not a two-attempt task; restart only when idle). The budget is a per-process tripwire; the provider balance is account-wide, so there is no absolute bound. Added a 402 route test (not billed, not retried).
- Metrica: `.dockerignore` omits `public/data/metrica-example.json` and `scripts/import-metrica.mjs`; local source is intact. `qa/context-build.mjs` (12 checks) confirms absence from the built output, a 404, and that the app still opens. The Metrica README asks for responsible use and attribution; no standard license was detected.
- Self-hosted preparation: `deploy/docker-compose.yml` (loopback 127.0.0.1:8080, 512m, read-only, cap_drop ALL, stop grace 200 s), `deploy/Caddyfile.touchline`, `deploy/touchline.env.example`, `fly.toml` moved to `deploy/historical/` as superseded, `npm run package:release` with a secret scan, and extra `remote-verify` checks. Build memory measured: npm ci 291 MB, build 373 MB, server bundle 127 MB peak.
- Not verified: the Docker image was never built (daemon stopped); the Caddy block was never validated (no binary); the hostname, DNS and server renewal are unconfirmed. Compose was checked with `docker-compose config` only.
- Results: `npm test` 282 passed, 4 skipped; both builds pass; `git diff --check` clean; production-smoke 19/19; context-build 12/12; remote-verify --local 19/19; pipeline 14/14; print 17/17; state-matrix 45/45.

## 2026-11-29 Kiro: live-verifier deadline and rollback correction (independent AI review `SELF_HOSTED_RELEASE_REVIEW_2026-11-29.md`)

- Live deadline: both live waits in `qa/remote-verify.mjs` now use `waitForLiveResult` with one named `LIVE_RESULT_DEADLINE_MS` = 450 s (`qa/live-wait.mjs`), above two 180 s attempts and the 400 s Caddy header timeout. A real error notice or real expiry still fails. Checked with a scripted page on virtual time (`qa/release-checks.test.ts`): a result at 340 s fails the old 280 s deadline and passes the new one; a result after 450 s fails; an early error fails. Setting the constant back to 280 s fails that test. No paid call and no real waiting. The worker trace and its negative controls were not touched.
- Rollback: `docs/DEPLOYMENT_PLAN.md` now separates undoing a first installation from rolling back an update. Before an update the running image is tagged `touchline-lab:previous` and archives are kept in `/opt/touchline/releases`. Rollback extracts the previous archive into an empty directory, swaps it in, re-tags the retained image and runs `docker compose up -d --no-build`. The env file, PostgreSQL, retired sites and other Caddy config are not touched; Caddy is validated before any reload. The fixture test shows a failed-release-only file is absent after the restore, with a negative control showing the old extract-over method keeps it. This is a directory check only. Docker image rollback is untested because no image exists.
- Cleanup: removed the duplicate `package:release` key and the repeated `.dockerignore` lines. Corrected the goalkeeper wording above (5 m/s applied to goalkeepers only).
- Renewal state: not checked. I have no access to the server console from here.
- Results on the final candidate: `npm test` 289 passed, 4 skipped (23 files); both builds pass; `git diff --check` clean; `qa/context-build.mjs` 12/12; `qa/remote-verify.mjs --local` 19/19; `qa/production-smoke.mjs` 19/19. Browser matrices were not rerun: no UI code changed. Evidence kinds: virtual-time stub (deadline), temporary directory (restore), local built server (verify, smoke). Real host, Docker image and Caddy: still pending.

## 2026-11-30 Kiro: thinking-mode switch, attempt records, comparison harness (task: `KIRO_LATENCY_OPTIMIZATION_PROMPT.md`)

Nothing was uploaded or restarted. The deployed version and the published archive (`1b94af30…1ca1a`) are untouched.

**Built**
- A (observation): every provider attempt now yields one `model-attempt` log line and an optional `meta.attempts` entry: task, request id, attempt number, requested mode, `finish_reason`, headers and body times, validation time, whether it parsed and validated, a fixed correction reason (`truncated`, `invalid-json`, `schema`, `constraint`, `execution`), token counts and receipt state. No prompt, reply, reasoning text or key is logged. Times are from this process; "headers" is not a first-token time. Proven execution defects name `planId` and `stepId`. `schema` vs `constraint` is told apart by the validators' wording; the others are certain.
- B (switch): `server/policy.ts` holds one table over the eight tasks. Default is `reasoning` (the original request) for all. `MODEL_MODE_DEFAULT` and `MODEL_MODE_<TASK>` change it; an invalid value stops start-up. `fast` sends `thinking: disabled` with no effort field; nothing else in the request changes. A failed first attempt is corrected once, always in `reasoning`; there is never a third call. A clarification (`session=null`) is a normal result. Cancellation, busy guard, origin check, throttle, per-attempt budget gate and receipt accounting are unchanged. `max_tokens` was not changed, so the unreceipted estimate is unchanged.
- Comparison harness: `qa/latency-bench.test.ts` (skipped unless `BENCH` is set), `qa/bench-lib.ts` (arithmetic, tested). Dry mode stubs the provider with recorded replies. Live mode needs `BENCH_MAX_CALLS` and `BENCH_MAX_TOKENS` and uses the same `UsageLimits` gate.
- Release tooling: `RELEASE_LABEL` gives a candidate its own archive name, and an existing archive is never replaced. The published archive hash was re-checked after the change.
- The live-case export that the compatibility test imports is kept as a byte copy in `docs/kiro-handoff/review-evidence/` because `docs/evidence` is not in the build context. `qa/context-build.mjs` caught this: the first version of the test broke the context build (`tsc -b` compiles tests).

**Verification (stubbed provider unless stated)**
- `server/modes.test.ts` (19): default is reasoning for every task; modes differ only in the thinking fields; fast then reasoning correction; fast-fast-never-three; reasoning stays reasoning; clarification is not retried; the call gate stops the correction; truncated / invalid JSON / schema / execution are told apart; log lines hold no prompt, reasoning text or key; a transport failure logs without invented timings. Making the correction reuse the first mode fails one test.
- `src/coach/case.test.ts` (+3): cases without attempts import, the recorded live export imports, valid attempts round-trip, malformed ones are refused.
- `qa/bench-lib.test.ts` (6): median, correction and failure counted, pairing, no tail estimate from small samples, order alternation, token-limit start check.
- Real model: **not run.** Browser: **not run** (no UI code changed).

**Decisions and open items**
- Default stays `reasoning` for every task. No task has a quality comparison.
- C (repair only the failing program) and D (staged feedback) are not done: they depend on the measured breakdown. Truncation of the 226 s intake is still unproven because the old log lacks `finish_reason`.
- The paid matrix is waiting for an owner-approved call and token limit. The deployed allowance (21,874 tokens left in the 2026-11-30 snapshot) cannot cover one pair.

## 2026-11-30 Kiro: fixes after the independent latency review (`KIRO_LATENCY_BENCH_REVIEW_2026-11-30.md`)

The mode table, single shared correction and attempt records were kept as they were. No paid call was made. The deployed version and the earlier archives were not touched.

- Verdict (`qa/bench-lib.ts`, `qa/bench-matrix.ts`): a pair is comparable only when both modes returned the expected kind of result and passed every required computed check. Failed, refused, wrong-kind and quality-failed cells keep their time in separate fields. No valid pair gives `cannot-judge`; a 30% gain stays `pending-manual-review` until a manual review is recorded. The reviewer's three probes are tests, and each fooled the old rule (reproduced in the test file) and fails the new one. Setting validity to "request succeeded" fails 4 tests.
- Evidence (`qa/bench-run.ts`): each cell is written at once and exclusively with its business JSON, request digests, attempts and ledger entries, including cells that fail or throw. `summary.json` is written in a `finally`. Per run directory, manifest with SHA-256 digests of inputs, prompt/schema/validator sources and config; existing evidence is never replaced; resume repeats nothing and refuses changed inputs.
- Budget (`qa/bench-budget.ts`): `BENCH_MAX_TOKENS` is a hard limit for the experiment. Every provider request, corrections too, reserves real request bytes plus `max_tokens` first (`beforeProviderCall` now receives the request size; `onProviderNotCharged` releases refused requests). Receipts replace reservations; missing receipts keep the conservative charge; the ledger is on disk before the send; a resume cannot raise limits and charges an interrupted request in full. Replacing the reserve with a constant fails 6 tests. Production soft limits are unchanged.
- Local wiring (`server/local-env.ts`): `MODEL_MODE_*` in `.env.local` reaches the dev/preview plugin, shell wins, invalid stops start-up. Checked with temporary files and stubbed requests; the real `.env.local` was not read or changed. Dropping the prefix fails 5 tests. A build with `MODEL_MODE_INTAKE=fast` in the shell leaves no `MODEL_MODE` or `thinking` text in `dist/`.
- Intake is the first experiment to run. The reserve per intake attempt is about 34,500 tokens, so a 100,000-token limit fits a pair at the previous run's real cost. The command is in the latency report. Not authorized, not run.
- Results: `npm test` 355 passed, 5 skipped; both builds pass; `git diff --check` clean; production-smoke 19/19; remote-verify --local 19/19; context-build 12/12. No browser run: no UI code changed. Real model: not run.

## 2026-11-30 Kiro: first paid experiment `latency-intake-pair-1` (owner-approved)

Approved scope: `live-original:intake`, fast and reasoning, at most 4 provider calls, 100,000-token hard limit from the experiment gate, no change to production limits, no deployment, no default switched. Run once, no rerun, no new run id.

- Result: 2 provider calls, 25,001 tokens charged (fast 8,223 and reasoning 16,778, all with receipts), no correction in either mode, ledger and process counters reconciled. Evidence: `docs/evidence/kiro/bench/latency-intake-pair-1/` (manifest, ledger, summary, two cell files with the final business JSON, `manual-review.md`).
- Time to a result: fast 14.9 s, reasoning 63.2 s (one provider call each). Both passed all 7 automatic checks, so the computed reduction is 76.5%. The verdict stays `pending-manual-review`, and my manual review found the fast set unacceptable (0 of 48 inputs retained for all three options; two options make #6 wait with the ball beside the presser), so the speed-up is NOT counted as met.
- Not reviewed: training usability (no practice was generated by this run).
- Added `qa/inspect-bench-cell.test.ts` (on demand, skipped without `CELL_FILE`) to print a saved cell's programs and per-step executor status.
- One pair says only that further testing is worth considering. It does not show that fast mode is better, and it cannot separate the mode from run-to-run variation.

## 2026-11-30 Kiro: conclusions after `latency-intake-pair-1`, second review (offline only)

No provider call, no rerun, no deployment, no default switched, no new archive. The original evidence of the run is unchanged: SHA-256 of `manifest.json`, `ledger.json`, `summary.json`, both cell files and `manual-review.md` were checked identical after the work.

- Review result in the verdict (`qa/bench-lib.ts`). `summarize` takes reviews instead of a "review done" flag. A review has a reviewer (`ai` or `human-coach`), the evidence it read, and items that are pass, fail, pending or not-run. Fail removes the cell from the comparison; pending, not-run or missing is never a pass; an AI review can lead to `pending-coach-review` but never `met`. The automatic time difference stays in the file as `autoComparable`, labelled descriptive. First test reproduces the old rule calling the fast pair `met`; mutations that let a failed review pass, or count an AI review as a coach's, fail 3 and 2 tests.
- v2 rule `supportedCandidate` (`qa/bench-matrix.ts`), written after seeing the pair and labelled so. For an input that asks for retention: objective must stay `retain` and at least one constraint-respecting plan must have `retained - stalled > 0` in the shared pool. Replayed on the saved results: fast fails (0 of 48 in all three options), reasoning passes (third-player 69 of 72, none stalled). Retained-but-stalled does not count; a chance session is `unchecked`, not failed; inputs with no written standard (the other two scenarios) are `unchecked` and cannot pass yet. A pass means simulated support in the pool only. Mutations (ignore stalled, apply the rule to every input) fail 1 and 2 tests.
- Brief rule `citedTracesMatchPlan`, frozen before any brief run. The quality rules version is written into each manifest and cell file and into the config digest.
- Evidence added next to the run, not over it: `manual-review-supplement.md` (three corrections: guard skips instead of "lost before the carry"; `tp-2` blocked by the dependency on `tp-1`, `end: 4` is a window deadline; receiver id 11 is home #10; the reasoning third-player combination ran only to its fourth step), `reviews.json` (AI reviews, structured), `post-review.json` (conclusion with hashes of the originals). Result: as run plus reviews `review-failed`, with v2 `cannot-judge`, both `meetsTarget: false`, speed-up not proven, no coach review, training usability not run.
- Copies of the two saved cells in `docs/kiro-handoff/review-evidence/` so the new tests also run in the Docker build context (JSON imports of files outside it would break the image's type check). Byte-identical to the originals.
- Proposal for the next paid run (not authorized): `frozen-live-case:brief` pair, 4 calls, 120,000-token hard cap; worst reservation 59,137 per attempt against about 15,700 really used last time. In `docs/evidence/kiro/2026-11-30-brief-pair-proposal.md`.

## 2026-12-01 Kiro: second paid experiment `latency-brief-pair-1` (owner-approved)

Approved scope: `frozen-live-case:brief`, fast and reasoning, at most 4 provider calls (corrections included), 120,000-token hard cap on its own ledger, reservation by real request size, no extra allowance, no rerun, no use of the pair-1 leftover, production limits and defaults untouched, no deployment. Run once under quality rules `v2-supported-candidate`, frozen in the manifest before the first call.

- Usage: 2 provider calls, 29,835 tokens charged (fast 12,593, reasoning 17,242; both with receipts), no correction, ledger and process counters reconciled. About 0.02 US dollars at the reviewer's quoted prices. Evidence: `docs/evidence/kiro/bench/latency-brief-pair-1/` (manifest, ledger, summary, two cell files, `briefs.md`, `reviews.json`, `post-review.json`). The original files were checked byte-identical after the review work.
- Wait: fast 10.2 s, reasoning 62.8 s (one call each). Both returned `insufficient-evidence`, and both passed the three automatic checks (real evidence ids, cited traces belong to the recommended plan, no best-tactic verdict), so the automatic difference is 83.7%, labelled descriptive.
- AI review (not a coach review): fast **failed** factsAndEvidence (said all three plans "retain possession against the cover program", but p2 lost 4 of 24 there and p1's 24 retained runs were all stalled) and **failed** stallDisclosure (stalls are never mentioned); insufficientEvidenceWording passed; adviceMatchesExecutionTrace pending (names away #8's jump as the deciding cue although the cited traces end with away #6 winning the ball). Reasoning passed facts, wording and stall disclosure; adviceMatchesExecutionTrace pending (one ambiguous sentence about the bounce plan). Verdict: `review-failed`, `meetsTarget: false`, no coach review, speed-up not counted.
- The automatic checks passed a brief that omitted the stall disclosure. A computed check for it is not added after seeing this result; it would be a v3 rule for the next run.
- Code: `qa/post-review.ts` no longer carries text from another run (statement built from the data; retroactive pass only when the run's rules differ from the current ones). `qa/inspect-frozen-evidence.test.ts` (on demand, `INSPECT_FROZEN=1`) prints per-plan pool numbers, per-opponent turnovers and trace steps.

## 2026-12-01 Kiro: the brief states the simulator's facts itself (offline only)

No model call, no new allowance, nothing deployed, no default mode changed, no release package rebuilt. The files of `latency-intake-pair-1` and `latency-brief-pair-1` (manifest, ledger, summary, cells, reviews, `briefs.md`, `post-review.json`) were checked byte-identical at the end. Report: `docs/evidence/kiro/2026-12-01-brief-facts-report.md`.

- `src/coach/brief-facts.ts` (new): one module for the page, the print view, the model request and the benchmark. Per option: samples, retained, stalled, lost, shots, the stall sentence ("All 24 retained runs stalled." / "K of N retained runs stalled." / nothing), per-opponent lost balls and shots (retention per opponent is not counted, so it is not stated), counterexample found or not; per trace: the ending event and who won the ball by team and shirt number, each step's status with its reason, the named events; a run repeated by another trace of the same option is marked. Evidence of another version, an older engine or a changed situation gives no numbers and a reason.
- `src/coach/ui/SimulationFacts.tsx`, `Brief.tsx`, `workbench.css`: the "What the tests show" card first, in every state of the page, including while the AI is writing, after cancel and after an AI failure; AI advice under a label saying it is AI-written and its suggested changes are not simulated; print styles and a beforeprint handler for the brief.
- `server/brief-input.ts`, `server/coach.ts`: a brief-specific request built from the same facts (17,762 B against 42,753 B for the frozen case; worst-case reservation 34,146 against 59,137 tokens). Task text now asks for coaching, not statistics, and for claims to match their trace. Schema, validation and the single correction are unchanged; practice design keeps its own prompt. One server test asserted on the old JSON (`"runs":96`) and now asserts the facts text.
- Benchmark rules `v3-program-facts` (`qa/bench-matrix.ts`): program checks apart from model-text checks; cell files save the model's raw brief and the user-visible record (program lines, then the model's text untouched) and a `checkSource` per check. `qa/bench-run.ts` stub routing was updated for the new task text (the dry-run replay had silently sent the brief request the practice reply until a test caught it). v2 results and pair 1/pair 2 verdicts are not rewritten.
- Browser check `qa/brief-facts.mjs`: 31 / 31 (scripted responses, headless Chromium). While writing it the first wording "Never kept the ball" was found misleading for a chance case (43 shots, 0 retained); the wording is now "Retained the ball in N of M runs", with shots counted separately.
- Tests: new `brief-facts.test.ts` (21), `ui/Brief.test.tsx` (13), v3 cases in `qa/bench-matrix.test.ts`. Mutations: stall sentence never produced, evidence of another version accepted, "Number 6" naming: 11, 3 and 8 failing tests.
- Copies of the saved pair-1 results and reviews in `docs/kiro-handoff/review-evidence/` so the new tests also compile in the Docker build context.
- Next: `docs/evidence/kiro/2026-12-01-brief-pair-2-proposal.md` (4 calls, 100,000-token cap, own ledger, v3 checks and review items fixed in advance). Not authorized, not run. Pair 2 against pair 1 is not a mode-only comparison; only the two cells inside pair 2 are.
- Not verified: anything about real model output under the new request; coach review.

## 2026-12-02 (Kiro): semantic fixes before latency-brief-pair-2 (after independent AI review probes)

- Step facts now carry `started` and `completed` instead of `happened`. A step that began but did not finish (the frozen intercepted pass `p1-pass-4-alt`, 1.8 s, intercepted at 1.956 s) reads "started at 1.8 s, did not finish (the pass did not complete)". Skipped and not-started steps still read "did not run" / "did not start".
- The brief prompt no longer says an unfinished step did not happen. It says it was attempted but not completed.
- `incomplete` events: worded "The sequence did not complete" unless the executor says the receiver did not make contact. A carry that ran out of time no longer reads as a missed pass.
- Wording: retained = still in possession when the run ended (at most 10 s); lost = intercepted, tackled, out or not received, not always taken by an opponent. Facts page and brief prompt.
- Regressions written first (10 failed before the change): intercepted frozen pass, guard-skipped pass, time-window carry, not-received pass. Prompt wording test in `qa/brief-input.test.ts`.
- Rules v3 amended before any run used it: `stallDisclosure` split into program disclosure and AI consistency. Pair-2 proposal updated (request 18,235 B, reservation 34,619, correction is larger, reasoning runs first). Pair 1 not re-judged. New request capture: `docs/evidence/kiro/brief-input/after-2026-12-02.*`.
- Checks: `npm test` 431 passed, 10 skipped; both builds, `git diff --check`, context build 12/12. No browser rerun, no model call, no experiment file touched.

## 2026-12-02 (Kiro): latency-brief-pair-2 ran once (owner-approved)

- Scope as approved: `frozen-live-case:brief`, reasoning then fast, 2 provider calls (limit 4), 17,596 tokens charged (limit 100,000), no correction, ledger and process counters reconciled. Reservations 34,619 / 34,595. Nothing deployed, no default mode changed.
- Time: reasoning 33.7 s, fast 9.4 s (finish_reason stop for both). Automatic checks (3 model-text, 4 program) passed for both.
- AI review (not a coach): fast fails `factsAndEvidence` and `stallDisclosure` (its text says every retained run stalled; only p1-turn-left's did). Reasoning passes both. `adviceMatchesExecutionTrace` pending for both, for a coach. Attempted-but-unfinished and not-started steps were worded correctly by both.
- Evidence: `docs/evidence/kiro/bench/latency-brief-pair-2/` (raw AI text, program facts and the user-visible version per mode in `briefs.md`/cells; `reviews.json`; `post-review.json`). Original files hashed in post-review.json.

## 2026-12-02 (Kiro): judge candidate, reasoning default

- Decision: no default mode changes; fast switch kept, not enabled. A/B on the frozen case paused.
- Added one general rule to the brief prompt (comparisons such as safer/safest need metric, options and situation; completing one step is not plan retention; propose new actions as tests). No keyword filter, no extra model call. Request now 18,752 B, reservation 35,136. Not tried on a real model.
- Supplement to the pair-2 review in a new file (`review-supplement-2026-12-02.md`), recording the independent AI review's confirmation of home #6 at (52, 34) and the unsupported comparative phrases. Original reviews/briefs/post-review untouched.
- Candidate note with trial flow and next-acceptance proposal: `docs/evidence/kiro/2026-12-02-judge-candidate.md`.
- Checks: `npm test` 432 passed, 10 skipped; both builds; `git diff --check`. No browser rerun (no UI change). No model call.

## 2026-12-03 (Kiro): single-flow acceptance entry (offline only)

- Candidate archive checked unchanged: sha256 `c336963b...b720f` (the file on disk matches). Source for the flow is unchanged application code; only `qa/` files and docs were added or touched (`qa/bench-run.ts` now exports `post`, `writeNew`, `writeAtomic`).
- Added `qa/flow-run.ts` (intake -> revise -> brief -> training through `createModelHandler`, reasoning mode forced, `ExperimentBudget` before every provider call and after every receipt), `qa/flow-stub.ts` (stub with markers), `qa/flow-run.test.ts` (16 tests), `qa/judge-flow.test.ts` (opt-in; `FLOW=dry` or `FLOW=live`).
- Attempt gate: the ledger's `callsStarted` excludes released reservations, so it cannot count a request the provider rejected. The flow counts real fetches (`sent`) and refuses the next admit at the limit; `UsageLimits.dailyCalls` is a second gate. Mutations: sent gate and daily gate both off, and sent gate replaced by `callsStarted`, each fail the rejected-attempt test.
- Offline results: chaining (markers from each reply appear in every later request, the revised option is in the brief, the brief marker is in the training request), correction reserved at its own larger size, token refusal one token short, no-receipt conservative charge (three unreceipted calls left no room for the fourth), provider failure keeps earlier steps, clarification, no-counterexample "not covered", `still-fails` reported as is, run directory reuse refused with nothing sent.
- No model call, no deployment, no default mode change, no candidate rebuild, no original experiment file touched.
