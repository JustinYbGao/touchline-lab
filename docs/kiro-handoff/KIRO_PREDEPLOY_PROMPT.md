# Kiro continuation — targeted fixes before deployment verification

> Superseded on 2026-11-28 after these three repairs. Independent checks now pass 255 tests (4 diagnostics skipped) and both builds. Use [KIRO_JUDGE_DEMO_PROMPT.md](KIRO_JUDGE_DEMO_PROMPT.md) for the one newly reproduced admission defect and the owner's selected judge-demo preparation. The following instructions are historical; do not repeat them as unfinished tasks.

Continue in the current `touchline-lab` repository. Local acceptance and production preparation have advanced; do not repeat the broad frontend redesign or rebuild the application. Preserve existing uncommitted work, source provenance, saved cases, task-5 regression/constraints, duplicate-revision protection and the all-failed result state. Discuss progress in Chinese; product UI/coaching prose stays English.

Read `docs/kiro-handoff/REVIEW_2026-11-28.md`, your latest `docs/kiro-work-log.md`, `qa/README.md` and `docs/DEPLOYMENT_PLAN.md`. The reviewer independently passed 222 tests with 3 on-demand diagnostic skips and both builds; this is review evidence, not another Kiro run. The specific findings below control the next scope.

## A. Fix provider-use accounting and the budget claim

Inspect `server/plugin.ts`, `server/deepseek.ts`, `server/limits.ts`, `server/production.ts`, and their tests. Currently the limiter sees usage only after an output passes validation.

1. Write a failing route-level regression: a valid application request gets two invalid provider responses, each reporting 100 input + 60 output tokens. The request must fail, but the accounting must record 320 tokens. Use a test-only provider stub, not a live key.
2. Account each received usage record exactly once, before application-level validation can discard it. Cover first-attempt success, invalid-then-valid correction, invalid-then-invalid, and a known first receipt followed by a transport failure. Keep response metadata aggregation correct without double-charging the limiter.
3. Define treatment of missing/partial usage, aborts and timeouts. Known input/output usage must not be discarded merely because optional cached/reasoning details are absent. Do not silently treat an unknown provider cost as zero or claim exact accounting where no receipt exists.
4. Test the admission boundary: 190 used against a setting of 200, followed by 160 reported tokens, currently reaches 350. Choose an explicit honest budget contract. For this demo, accurate per-response accounting plus a documented soft stopping threshold is acceptable; if implementing a strict reservation cap, cover input/output bounds, corrections, unknown receipts and restart persistence. Do not label a soft threshold a guaranteed daily/monthly spending ceiling.
5. A correction must not bypass the chosen admission/budget policy. If allowance is exhausted, stop further provider work with an actionable response while keeping prior usage and the original candidate/case intact.
6. Separate request throttling from paid model-work accounting. `beforeModelTask` currently increments the task counter before busy/body validation; ensure documentation and tests say what is counted, and that a rejected no-provider request is not presented as a billed provider call.
7. Update `docs/DEPLOYMENT_PLAN.md` and relevant environment comments to match the implemented guarantees and limitations. Existing price figures are dated estimates; verify official current sources if updating them. Hosting, process restarts and provider spending controls must not be conflated.

No live provider call is needed to verify the negative accounting paths. Reuse the existing middleware/production harness. Keep the solution proportionate to a single-instance demo; do not introduce a billing platform.

## B. Add generation-specific execution diagnostics without breaking imports

The saved-case contract and new-output admission checks have different purposes. Do not tighten the shared `parseSession`/storage importer to reject valid old cases.

1. Inspect the saved v1/v2, constrained-central and constrained-winger examples and existing action diagnostics. Select one concrete scheduling defect to cover before changing the prompt again.
2. Add a small explicit generation-time boundary after structural validation for newly authored programs. Cover relevant create/intake, program refresh/controlled repair and revision paths; clarification with no session bypasses program checks. Reuse the existing executor and bounded model-correction mechanism.
3. Distinguish contract-level impossibility from tactical risk. Unreachable action dependencies/time windows can trigger a corrective request. A long carrier hold under pressure or a blocked passing lane may be a valid tactical comparison; expose the observed risk and avoid presenting it as an executable improvement without evidence. Do not globally ban `hold`, add a blanket fixed-delay ban, require every option to win, or silently alter coach positions/opponents.
4. Keep guard-skipped branches and deliberate possession retention valid. Where the engine cannot establish a deterministic error, use a diagnostic rather than rejecting a plan solely for a poor score. Reuse current execution reports where practical rather than adding a new large persistence model.
5. Add regressions for fresh bad scheduling, a valid intentional hold/guarded branch, bounded correction, and importing/replaying the historical case unchanged. Generation-only validation must not silently change engine semantics or old evidence.
6. Make one bounded live check of the affected scenario after deterministic checks pass; retain before/after programs and traces and report whether it improves. Do not repeat generations until one looks good or claim a one-pair causal evaluation.

## C. Make the production worker-rerun QA meaningful

In `qa/production-smoke.mjs`, waiting for `216` after loading the already-tested example and then passing a literal `true` does not establish a fresh calculation.

1. Observe a new worker job starting and the corresponding completion being applied after the explicit button click. Use actual job/message evidence or suitable test-only instrumentation; the new run may legitimately produce identical numbers.
2. Add a negative control that suppresses the second completion or otherwise prevents that computation. The QA check must fail; it must not accept the previous count.
3. Keep the production test on the built production server and make its lifecycle explicit. The shared QA helper should not unnecessarily start a separate Vite server for a production-only run.
4. Rerun the production smoke test and relevant state checks with isolated contexts. Preserve previous screenshot provenance and label new captures. Scripted checks, recorded data and live calls remain distinct.

## Completion and release boundary

- Run relevant regressions, `npm test`, `npm run build`, `npm run build:server`, `git diff --check` and the corrected production QA. Report actual outcomes, skipped diagnostics and any environment limitation. If a temporary loopback listener is blocked, identify the permission issue; do not convert skipped server assertions into passes.
- Record the actual Kiro changes and evidence in `docs/kiro-work-log.md`. Keep these reviewer findings separate from the implementation you perform.
- This is a bounded follow-up, not another design round. Continue routine local implementation and checks without requesting confirmation for each file.
- Afterward prepare deployment verification: actual image build when Docker is available, resource measurement and one live model flow through the production server. Use the current code and known limits; do not claim these checks were already done.
- Public deployment, paid resources, credentials/password distribution, license/repository publication and evidence-case publication still require the owner's concrete release choices. Prepare the configuration and reviewable cost/access proposal before requesting those decisions. Do not publish during this local follow-up.
