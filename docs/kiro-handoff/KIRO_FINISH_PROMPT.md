# Kiro continuation — finish acceptance and decision quality

**2026-11-28 follow-up:** The local acceptance pass and deployment preparation are now reported complete. Continue with [KIRO_PREDEPLOY_PROMPT.md](KIRO_PREDEPLOY_PROMPT.md) for the specific accounting, generation-boundary and QA findings in the new review. Do not restart the completed work below.

Continue in the existing `touchline-lab` checkout. This is the next assignment after your A–C frontend changes and partial D validation. Preserve those changes, your task-5 constraint/regression implementation, existing uncommitted work and local cases. Do not repeat the broad redesign or use the separate `touchline-lab-kiro` rebuild folder.

Read `docs/kiro-work-log.md`, `docs/kiro-handoff/REVIEW_2026-11-26.md` and the relevant remaining checks in `docs/superpowers/plans/2026-11-25-kiro-frontend-refresh.md`. The original behavioural contracts still apply. Speak Chinese to the owner; product UI and generated coaching prose are English.

An independent AI review reran the existing 19-file / 204-test suite, build and diff check on 2026-11-26. That is a review result, not your new run. Record the state at your own next milestone and do not inflate Kiro's work log with reviewer actions.

## 1. Close the visible responsive defect

- Fix `.tactical-test-pipeline` in `src/coach/ui/tactical-tests.css` so all its existing stages remain available at 390 px. Prefer a readable wrap/compact grid; do not clip the tail, hide real steps, shrink text until unreadable or rely on an undiscoverable horizontal scroll. Inspect the interaction of its flex layout/margins and the summary container's overflow.
- Check at 390 px and 1440×900. Verify the page width, stage visibility, focus and action availability with actual DOM/interaction checks, not only a screenshot.
- Refresh final screenshots of the revised three-number regression block in the current source. The previous live-revision capture predates that presentation. Preserve its historical provenance and label the new captures clearly.
- Keep the current design scope. Fix these concrete layout issues without another general visual rewrite.

## 2. Establish useful, explainable tactical output

The previous live revision returned `still-fails`; keep that result. Do not lower the 0.12 threshold, change the frozen opponent/comparator or reclassify stalled actions to turn it green. Likewise, all options having counterexamples is not by itself a defect or proof that every option is unusable.

- Recover the existing recorded-example program and, if available, the failed live revision from the test case/export. If the latter was not preserved, say so and reproduce a new explicitly identified case; do not fabricate the old response.
- Inspect one representative poor plan and its action diagnostics/events under a fixed input. Determine which action first stalls or loses possession, what its dependency/timing/receiver state is, and whether the result reflects an actual tactical failure, an unreachable generated program, a prompt/schema mismatch or an executor bug.
- Record a concrete diagnosis with plan/step, time and condition identifiers. Fix only a reproduced defect and add a meaningful regression. Engine semantics changes require version/artifact handling; generation changes must stay scenario-specific.
- Run the missing central-midfielder scenario using the acceptance examples. Check exact sketch preservation, valid actors/dependencies and executable ball actions. Keep the existing winger/left-side evidence; rerun them when relevant changes could affect them.
- Produce at least one end-to-end coaching explanation supported by actual traces: which option is useful under which conditions, what defeats it, and what cue the drill should train. It may recommend an existing alternative when a revision is worse. Do not insist every revision passes or every option is good.
- If no useful choice is supported, report that precise quality gap and its diagnostic evidence. An HTTP 200 and a completed batch alone do not meet this acceptance criterion. Do not endlessly regenerate until a favourable result appears; preserve attempted results and distinguish fixtures from live generations.

## 3. Verify typed constraints through the complete revision path

The earlier real request exercised `fixed-start`. Direct helper tests for `avoid-action` and `stay-behind-ball` are valuable but do not cover the full correction/rejection route.

- Add route-level integration coverage using a deterministic test-only provider stub or existing mocking mechanism. Drive the real request validation and revision handler; do not add a production bypass endpoint or weaken validation.
- Cover a structurally valid provider response that violates `avoid-action`, followed by a corrected response. Assert the typed rules reach the provider prompt, the violation triggers the single allowed correction and the valid result is returned.
- Cover a trace that violates a feasible `stay-behind-ball` rule and a provider that remains invalid after the correction. Assert the request fails without an accepted revised candidate. Use an initial board that satisfies the rule, so the test demonstrates an output violation rather than an impossible starting constraint.
- Preserve coverage for `fixed-start`, malformed constraint input, cosmetic-only revisions and keeping the original scene/opponents fixed. Reuse existing tests where they already prove the required behaviour.
- Separately run a real constrained revision with feasible `avoid-action` and `stay-behind-ball` rules and inspect the returned program/trace. It can pass validation while still failing tactically; record those statuses separately.
- Do not require a live provider to randomly return an invalid response. Deterministic negative integration tests prove rejection; live tests assess actual generation. Label the evidence types accurately.

## 4. Finish browser state and practical-output acceptance

Use the available headless Chromium workflow if the interactive browser tool still cannot reach localhost. Keep reproducible QA scripts/instructions and non-sensitive fixtures in the repository or an explicitly documented location; temporary dependencies alone must not be the only way to repeat the evidence. Avoid changing global browser settings or terminating the existing 5173 server. If a development server needs restarting, identify the relevant process and preserve unrelated sessions.

Run and record pass/fail/not-run for each row. Fresh isolated browser contexts and test cases should protect the owner's existing data.

| Check | Required observation |
| --- | --- |
| Central midfielder | Different-position intake, usable programs and an evidence-grounded practice; not merely a translated winger example |
| Insufficient input | Focused clarification, no invented confirmed facts, draft retained |
| Prose/board conflict | Explicit conflict question; latest text, coordinates and carrier retained |
| Cancel during generation/revision | Busy state ends; late completion cannot append a case/revision or clear newer input |
| Switch cases during a request | A late response cannot overwrite or display evidence for the newly selected case |
| Drag after testing | New revision and stale evidence handling; old analysis/brief/practice is not presented as current |
| Reload and JSON round trip | Case, active revision, sketch, constraints and retest survive with valid lineage/reproducibility; no silent data reset |
| Keyboard drag | Focus a player, move with arrow keys, verify actual coordinates and carrier/ball consistency |
| Print | Generated training instructions and diagram remain readable, complete and unclipped; identify whether checked in print preview or rendered print output |
| Reduced motion | Decorative motion respects the setting while user-controlled replay remains usable |
| Narrow layout | All pipeline steps and primary controls reachable, no page-level overflow |

For network timing/cancellation/conflict-negative paths, deterministic test responses or delays are acceptable when explicitly labelled. Keep real-provider scenarios separate; do not call scripted fixtures live AI. Add assertions for interactions/state, then inspect captures for rendering. A final screenshot alone does not establish a round trip or a cancelled request.

## 5. Close the local milestone and prepare release

- Run affected checks as you work, then `npm test`, `npm run build` and `git diff --check` after the final change. Report actual results and the existing chunk advisory if it remains relevant.
- Record code changes, root-cause findings, live versus stubbed checks, screenshot/script locations and unresolved gaps in `docs/kiro-work-log.md`. A–C implementation and A–D acceptance must have separate statuses. Keep inherited prototype, independent AI review and Kiro implementation attribution accurate.
- Leave a reproducible walkthrough: describe/sketch → generate options → common tests → failing-input replay → constrained revision/regression → coaching choice → practice. Preserve an honest failed revision as well as any useful alternative/improvement actually observed.
- Once local acceptance is complete, prepare the deployment configuration and concrete hosting/cost/access plan. The app needs a working server for model endpoints, server-only credentials and appropriate usage controls; static `dist` alone is insufficient. Present any required publication/cost decision only after the setup is reviewable. Do not publish or claim deployment as part of this local milestone.

Continue necessary local implementation and checks without stopping after each small fix for approval. If a tool or credential is genuinely unavailable, report the specific block and finish independent work. Do not substitute more decorative features for these remaining checks.
