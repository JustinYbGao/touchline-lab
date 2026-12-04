# Touchline Lab — Kiro implementation and verification plan

**Latest priority, 2026-11-25:** The owner chose continued development in this checkout. Execute [the frontend refresh and integration plan](../../../docs/superpowers/plans/2026-11-25-kiro-frontend-refresh.md) next. The separate full rebuild is no longer selected. The checklist below remains a product-coverage reference; task 5 has already been implemented by Kiro and needs remaining live/browser verification, not duplicate implementation.

> For Kiro: work in the existing checkout where available. Inspect inherited behaviour before implementing. Execute these tasks in dependency order and keep progress grounded in checks. These are deliberately unchecked: the inherited baseline is not evidence of future Kiro execution. A task may be completed by verification of inherited code, a targeted fix, or fresh implementation; record which occurred. Do not require unavailable external skills to use this plan.

**Goal:** Reproduce and finish a usable football coaching product whose AI options are tested through genuine counterexample search and translated into practice.

**Architecture:** Continue the React/SVG coaching workbench, server-validated model generation, deterministic TypeScript executor, worker-based shared-condition tests and fast-check counterexamples. Preserve immutable case revisions and evidence-grounded training.

**Tech Stack:** React, TypeScript, Vite, lucide-react, fast-check, Vitest, IndexedDB, Node model API. Exact current versions are in `package-lock.json`.

## Global constraints

- English UI/generated prose; Chinese or English input and Chinese progress communication.
- Preserve existing uncommitted work, case schemas, assets and secret configuration.
- No hard-coded tactical winners, fake probabilities, fake live calls or fabricated test counters.
- Software-testing evidence is visible; non-essential detail is collapsed.
- Existing source is the preferred starting point. New-build tasks do not justify deleting working supporting tools.
- One coherent working slice before optional infrastructure. No CV, voice, aerial physics or full-match AI in this plan.
- Do not publish/deploy as part of a local parity claim. Record inherited versus Kiro-produced work accurately.

## Task 0 — Establish the runnable baseline

**Requirements:** R1, R12, R13.

**Inspect:** `package.json`, `vite.config.ts`, `src/main.tsx`, `src/coach/Workbench.tsx`, all handoff documents. No product edits are required just to begin.

**Consumes:** Existing checkout or the portable reference package. **Produces:** A concise actual-state audit and a local running application.

- [ ] Determine whether source exists. If it does, read `git status`, keep changes, install with the lockfile only if needed and run `npm test` and `npm run build`.
- [ ] Start `npm run dev`; inspect `/#scenario`, `/#compare`, `/#training` and the supplied screenshots.
- [ ] Check missing/working API configuration without printing secrets. Leave the saved example available either way.
- [ ] Record inherited capabilities, failures and external blockers in a new dated Kiro work log. Do not copy the old 189-test result as your own fresh result.

**Acceptance:** Local UI renders; route entry works; current test/build outcome is known; baseline notes distinguish implemented from planned. If a build fails, fix its concrete cause before adding features.

## Task 1 — Preserve or build the coaching shell and dual input

**Requirements:** R1, R2, R13.

**Files:** `src/coach/Workbench.tsx`, `src/coach/ui/WorkflowGuide.tsx`, `Situation.tsx`, `IntakeBoard.tsx`, `src/coach/intake-board.ts`, `src/components/Pitch.tsx`, `playerMarkers.ts`, relevant CSS. Keep responsibility in these units instead of adding a second app shell.

**Consumes:** Coach text, optional sketch, purpose and case selection. **Produces:** `IntakeDraft` and validated `IntakeBoardInput` for the existing `createSituation` call.

- [ ] Ensure three primary steps and secondary tools are understandable with a clear new-analysis entry.
- [ ] Implement/verify suggested versus confirmed markers, dragging, keyboard movement, carrier/ball coupling, adoption, shirt/role editing and removal.
- [ ] Verify duplicate shirt rejection, stable IDs, boundaries and overlapping marker labels.
- [ ] Preserve per-case text/board drafts through reset, reload and case switching. A board reset does not erase prose.
- [ ] Inspect desktop and 390 px layouts, visible focus, empty state and one clear submit action.

**Checks:** `npm test -- src/coach/intake-board.test.ts src/coach/ui/workflow.test.ts src/components/Pitch.test.tsx src/components/playerMarkers.test.ts`; browser acceptance A01–A03, A12. For a fresh build, create equivalent invariant tests in these modules before connecting the model.

## Task 2 — Validate live AI understanding and corrections

**Requirements:** R2–R4, R12.

**Files:** `server/deepseek.ts`, `server/coach.ts`, `server/prompts.ts`, `server/plugin.ts`, `src/coach/client.ts`, `schema.ts`, `validation.ts`, `src/ai/schema.ts`, `validation.ts`, `src/coach/case.ts`.

**Consumes:** `createSituation(prompt, purpose, signal, conversation, board)`; current revision for later updates. **Produces:** Validated `IntakeReply` or clarification; scoped `UpdateReply`; new case revisions.

- [ ] Check actual provider configuration and preserve the server-only credential boundary. Do not change provider purely for novelty.
- [ ] Verify insufficient context asks useful questions, board-only follow-up works, and board/prose conflict does not overwrite facts.
- [ ] Verify all explicit sketch identities/coordinates/carrier survive completion of the 22-player scene.
- [ ] Exercise malformed IDs, cyclic dependencies, invalid timing, illegal team actions and source-label validation.
- [ ] Confirm correction versus what-if versus explanation semantics; manual movement invalidates programs/artifacts; cancellation cannot write stale results.
- [ ] With credentials, run one right-wing and one materially different-position live scenario. Capture actual model metadata and validation outcome; do not demand a particular recommendation.

**Checks:** `npm test -- server/server.test.ts server/deepseek.test.ts src/ai/core.test.ts src/coach/case.test.ts`; A02–A04, A10, A11. Missing key blocks the live checks only, not independent implementation.

## Task 3 — Execute the programs and compare them fairly

**Requirements:** R5, R6.

**Files:** `src/ai/simulation.ts`, `experiment.ts`, `contracts.ts`, `src/coach/analysis.worker.ts`, `src/coach/evidence.ts`.

**Consumes:** Valid `AiSession` and `SampleCondition`. **Produces:** `Rollout`, `BatchResult`, `CoachAnalysis`, reproducible events and action diagnostics.

- [ ] Preserve or implement completion-based dependencies, concurrent actors, possession/reception, interception, offside and pitch exits using calculated frames.
- [ ] Run identical frozen input twice and compare outcomes/events/frames. Include receiver-run/pass sequencing and intended-but-unstarted actions.
- [ ] Establish one shared pool for every candidate; calculate displayed run counts from actual dimensions.
- [ ] Ensure worker cancellation and exceptions propagate distinctly from valid tactical failures.
- [ ] Retain action diagnostics; no-applicable-action and stalled plans cannot become fabricated execution passes.

**Checks:** `npm test -- src/ai/execution.test.ts src/ai/core.test.ts src/coach/evidence.test.ts`; A04, A05. Any changed mechanics require an engine-version change and explicit historical-artifact handling.

## Task 4 — Expose genuine counterexamples in the test bench

**Requirements:** R6, R7, R13.

**Files:** `src/ai/experiment.ts`, `src/coach/evidence.ts`, `src/coach/ui/TacticalTests.tsx`, `tactical-tests.css`, `Explore.tsx`, `src/coach/Workbench.tsx`.

**Consumes:** Shared batch plus frozen programs/constraints. **Produces:** Verified `CounterEvidence`, exact-input replay, truthful visible test status.

- [ ] Implement/verify fast-check search, 128-evaluation bound, accepted shrinking and final replay of the original predicate.
- [ ] Separate generated property inputs, accepted shrinks, batch runs and shared conditions. Preserve seed and path.
- [ ] Distinguish missing search, no counterexample, rule breach and found counterexample in cards/reports.
- [ ] Verify candidate selection updates the matching report, exact condition and replay; baseline and same-input alternative labels are correct.
- [ ] Make explicit rerun execute again; keep technical details available in disclosures without overwhelming the page.
- [ ] Demonstrate an actual failure and a truthful no-counterexample case. Do not alter a live plan simply to force a preferred demo result.

**Checks:** `npm test -- src/coach/ui/TacticalTests.test.tsx src/coach/evidence.test.ts src/ai/core.test.ts`; A05–A07. Use the hold-only fixture in `TacticalTests.test.tsx` for the bounded no-counterexample/zero-action case.

## Task 5 — Close the revision regression gap

**Requirements:** R4, R8, R12. **Updated status:** Implemented by Kiro; see `docs/kiro-work-log.md` and the actual contracts/retest modules. The owner reported 203 tests passing afterward. Live model generation under constraints and browser interaction remain unverified. The original checklist below is retained as acceptance coverage, not an instruction to recreate this feature.

**Modify:** `src/ai/client.ts`, `server/plugin.ts`, `server/prompts.ts`, `src/coach/Workbench.tsx`, `src/coach/contracts.ts`, `case.ts`, `storage.ts`, selected-report UI. **Create if needed:** `src/coach/retest.ts` and `retest.test.ts` for the small pure regression computation, rather than embedding it in UI.

**Consumes:** Original plan/scene/opponents/constraints, verified failing condition and its original successful comparator(s), revised plan. **Produces:** An explicit computed regression result plus the updated shared batch.

Original artifact design sketch (historical; use the implemented `RevisionRetest` in `src/coach/contracts.ts` as the source of truth):

```ts
interface RevisionRetest {
  sourceRevisionId: string;
  originalPlanId: string;
  revisedPlanId: string;
  engineVersion: string;
  condition: SampleCondition;
  originalUtility: number;
  revisedUtility: number;
  referenceUtility: number;
  threshold: number;
  outcome: 'still-fails' | 'passes-original-check' | 'invalid';
  violations: string[];
}
```

Import `SampleCondition` from the existing contracts. Freeze the original qualifying baseline/alternative reference, using the stronger reference if both qualified, so the regression threshold cannot move after the revision. Replay the new plan under exactly the original condition. `referenceUtility - revisedUtility >= threshold` means the original check still fails; constraint breaches or invalid execution must not become a passing record. Passing this one check is not proof of universal safety. Preserve full reference provenance alongside this compact result as needed by the case format.

- [ ] Add tests for a revision that fixes the original check, improves average performance but still fails it, violates a rule, changes only wording, and attempts to change the opponent/scene.
- [ ] Pass typed `CoachConstraint[]` into the server revision path, validate it and ground the model prompt in it. Check returned actions against those constraints and compute runtime checks where required.
- [ ] Store original condition/comparators and compute the regression independently of LLM prose. Keep old and new plans available.
- [ ] Rerun common conditions and show both regression result and wider tradeoff. Do not interpret a new candidate as an improvement before tests finish.
- [ ] Extend import/export validation for the optional artifact with backward compatibility or an explicit format migration. Verify old cases still open.

**Checks:** Targeted retest tests, `server/revision.test.ts`, `src/coach/case.test.ts`, import/export tests and A08. Do not mark this task done solely because the existing “Revise & retest” button works.

## Task 6 — Turn evidence into usable coaching and practice

**Requirements:** R9, R10.

**Files:** `server/coach.ts`, `src/coach/schema.ts`, `validation.ts`, `ui/Brief.tsx`, `ui/Training.tsx`, `ui/practice.css`, `case.ts`.

**Consumes:** Current verified revision, server-recomputed evidence and `TrainingResources`. **Produces:** `CoachingBrief` and `TrainingPlan` with valid citations.

- [ ] Verify advice is conditional, cites actual traces and excludes forbidden plans. All-poor options may yield insufficient evidence.
- [ ] Preserve input resource counts and enforce existing player/GK IDs, focus possession, available time and requested half.
- [ ] Require at least one counterexample-derived variation when a verified counterexample exists, without calling the reduced drill numerically proven.
- [ ] Implement/verify setup diagram, phase selection, reset/rotation, observation/decision/execution cues and printable output.
- [ ] Verify stale training is not shown as current after scene/resources/engine changes.

**Checks:** `server/server.test.ts`, `src/coach/evidence.test.ts`, validation tests and A09. Use a recorded complete example without pretending it is a new live generation; separately verify a live call when credentials permit.

## Task 7 — Preserve the notebook-to-session development loop

**Requirements:** R11, R12.

**Files:** `src/coach/development.ts`, `development-schema.ts`, `ui/PlayerFile.tsx`, `DevelopmentReview.tsx`, `SessionLog.tsx`, `server/development.ts`, `storage.ts`.

**Consumes:** Source notes, confirmed observations, practice snapshot and actual recorded repetitions. **Produces:** Traceable hypotheses, reconstruction lineage, immutable practice sessions and usable CSV/JSON.

- [ ] Verify draft extraction preserves source excerpts; confirmation is explicit; perception may remain unknown.
- [ ] Verify review support/challenge links resolve and evidence scope is visible; edited sources invalidate old reviews.
- [ ] Verify Test this moment preserves the notebook and labels the board reconstruction as hypothetical.
- [ ] Verify baseline/practice/transfer logs freeze their practice and revisions; editing a future practice does not rewrite them.
- [ ] Verify unknown denominators, repetition editing and exports. Local video attachment is playback only, with honest reload behaviour.

**Checks:** `src/coach/development.test.ts`, `server/development.test.ts`, `src/coach/case.test.ts`, A13. A fresh build may implement this after Task 6; an existing build must preserve it throughout.

## Task 8 — End-to-end and handoff quality

**Requirements:** R1–R13.

- [ ] Complete every applicable acceptance check, including a different football position, no model, no counterexample, all-poor plans, overlap, cancellation and stale-artifact invalidation.
- [ ] Verify save/restore, corrupted-record recovery, JSON import/export and draft isolation. Never silently clear the browser database as a repair.
- [ ] Run `npm test`, `npm run build`, and `git diff --check`. Report actual counts/warnings, not historical numbers.
- [ ] Visually inspect desktop and narrow screens, print layout, keyboard focus and reduced motion. Save current screenshots that demonstrate real results.
- [ ] Record Kiro's actual changes, tests and remaining limitations in a dated work log, and keep `.kiro` in the repository.
- [ ] Leave a running local preview and a short user-facing description of how to exercise the main workflow.

**Definition of local completion:** The coach can input and correct a moment, inspect real tests, replay a verified failure, compare or revise a choice, and obtain an evidence-linked practice while retaining the case. A plan, mockup, animation-only pitch or green build alone is insufficient.

## Separate release checklist — do not conflate with local completion

- [ ] Choose and implement an actual server deployment for model endpoints; a static frontend alone is insufficient.
- [ ] Add production access and usage controls, secret configuration and clear error/timeout behaviour.
- [ ] Verify application/source access and asset/license notices, including selecting an appropriate project license with the owner.
- [ ] Prepare a sub-three-minute functioning demo and an accurate Kiro-use writeup; recheck current official submission rules.

Public release and submission are separate deliverables, not actions claimed by this handoff.
