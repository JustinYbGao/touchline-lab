# Touchline Lab — Kiro frontend refresh and integration plan

> Execution owner: Kiro, in the existing `touchline-lab` checkout. The owner chose continued Kiro development, with a substantial frontend redesign as the recommended next milestone. This supersedes the separate full-rebuild route. This document is a development brief, not application implementation or evidence of completed Kiro work. Implement the components in Kiro; no replacement UI implementation is supplied here.

**Goal:** Make a coach able to describe a moment, compare tested choices, understand a failure and create a practice through an attractive, understandable football interface.

**Architecture:** Recompose the React/SVG frontend around the existing case/revision state, API services, worker and evidence contracts. Preserve the deterministic executor, property search, storage and Kiro's task-5 patch. Fix a domain/API issue only when integration produces a reproducible failure; do not change simulation semantics to improve the demo.

**Tech stack:** Existing React, TypeScript, Vite, SVG, lucide-react, fast-check, Vitest and IndexedDB. Keep the working lockfile and provider configuration. No framework migration is required.

## Scope and design decision

The selected direction is a redesign of the actual coaching workflow and its visual composition. A cosmetic token update would leave navigation and evidence interpretation unresolved. Rebuilding the executor and server would add unrelated risk. Give Kiro meaningful ownership of the presentation, interaction states, integration fixes and verification.

Use a football broadcast/tactical-room character: a large useful pitch, athletic display type, near-black green surfaces, focused chartreuse actions, restrained stadium lighting and clearly differentiated teams. The old screenshots show functions and atmosphere; they are not a pixel-matching requirement. Kiro may substantially redesign navigation placement, layouts, components and styling.

Keep three primary steps: **Set the situation → Test the options → Build a practice**. Notebook, brief and session log remain available as supporting tools. Use one primary navigation system; avoid repeating a large side rail and a second large stepper. Give each state one visually dominant next action. Product UI and generated coaching prose are English; owner communication is Chinese.

## Non-negotiable behaviour

- Keep existing uncommitted work and all player/case/revision identities, local records, imports and exports.
- Reuse the actual model, worker, counterexample, revision and practice services. No fake completion, result counters or preselected winning tactic.
- Preserve confirmed sketch positions and ball carrier exactly, drafts through errors/navigation, and cancellation/stale-response guards.
- Keep software testing visible in coach language: run shared tests, find and simplify a failing input, replay, revise, retest the original failure. Put seed/path/raw traces in an accessible details panel.
- Show not-run, running, error/cancelled, found-failure, no-counterexample and invalid/blocked states distinctly. A successful HTTP call is not a successful football plan.
- Original-input regression and wider shared-batch performance are separate. One passing regression is not overall safety; no counterexample in a bounded search is not a pass.
- No video tracking, voice, 3D engine or new accounts system in this frontend milestone.

## Current evidence

Kiro's work log records task 5: typed revision constraints, `computeRevisionRetest`, persisted/validated retests and the report block. The owner relayed 19 files / 203 tests passing after that change. That is a reported result, not a fresh run for this phase. Live constrained model generation and the new report's browser interactions were not checked in that work. Do not reimplement task 5 just because an older checklist is unchecked.

The current source defaults first-time navigation to `player` through `Workbench.tsx` and `readView`. This phase should make a genuinely new visitor land on the situation input while respecting explicit routes and legitimate returning-user state. Tests should cover that distinction.

## File responsibilities

| Area | Existing files to inspect and change where needed |
| --- | --- |
| Shell, routes, case/revision/job orchestration | `src/coach/Workbench.tsx`, `src/coach/ui/workflow.ts`, `WorkflowGuide.tsx` |
| Natural-language intake and sketch | `src/coach/ui/Situation.tsx`, `IntakeBoard.tsx`, `src/coach/intake-board.ts` |
| Pitch, readable identity and actual replay | `src/components/Pitch.tsx`, `Pitch.css`, `playerMarkers.ts`, `src/coach/ui/Explore.tsx` |
| Test summary, failure and original-input regression | `src/coach/ui/TacticalTests.tsx`, `tactical-tests.css` |
| Practice resources, diagram, phases and print | `src/coach/ui/Training.tsx`, `practice.css` |
| Secondary tools | `src/coach/ui/Brief.tsx`, `PlayerFile.tsx`, `DevelopmentReview.tsx`, `SessionLog.tsx` |
| Shared visuals/styles | `src/coach/workbench.css`, `football.css`, `workflow.css`, `development.css`, `ui/FootballVisuals.tsx`, `ui/shared.tsx` |
| Preserve and integrate | `src/coach/case.ts`, `storage.ts`, `contracts.ts`, `constraints.ts`, `retest.ts`, `evidence.ts`, `analysis.worker.ts`; `src/ai/*`; `server/*` |

Extract a small component/hook when a changed responsibility needs it. Keep one application entry and one case/revision model. Do not produce a detached static mockup or maintain a second independent frontend.

## Phase A — Baseline, navigation and situation workspace

**Consumes:** Existing `IntakeDraft`, board state, case selection and clarification history. **Produces:** The same validated intake/clarification calls through a redesigned screen.

- [ ] Inspect `git status --short`, the actual modules above and `docs/kiro-work-log.md`. Run `npm test` and `npm run build`; report the actual baseline. Install dependencies with the lockfile only if needed.
- [ ] Start `npm run dev` on an available port. Capture the current three screens before changing them. Do not terminate an unrelated running server.
- [ ] Write a short layout rationale and implement the shell plus situation page in the real app. Continue using reasonable choices; do not stop at an audit or request confirmation for routine reversible edits.
- [ ] Make first-time entry open the situation input. Preserve explicit `#player`, other supported hashes, restored cases and drafts. Keep `#stress-test` compatibility if its alias is retained.
- [ ] Use a prominent editable pitch beside the coach's text. Keep carrier selection, confirmed/suggested markers, adoption, reset and player editing discoverable. Put secondary roster controls in a drawer/disclosure.
- [ ] Keep one generation action. Render clarification and validation errors in context without replacing the draft or board. Explain any disabled action and offer a next step.
- [ ] After generation, show the editable 22-player scene with concise facts/assumptions/rules and the action to test the options. Do not ask the coach to re-enter the same problem.
- [ ] Check pointer/keyboard dragging, boundary coordinates and crowded marker readability. Marker-label offsets must not change player coordinates.

**Verify:** First visit versus restored/explicit route, board/prose preservation after reset and errors, selected carrier identity and all confirmed coordinates. Use existing `workflow.test.ts`, `intake-board.test.ts`, `Pitch.test.tsx` and `playerMarkers.test.ts` for affected behaviours. Do not add tests just to assert fonts or CSS classes.

**Milestone:** A screenshot and functioning input screen in the real application, with actual intake integration. Continue to Phase B without requiring a new approval for every component.

## Phase B — Pitch-first tactical test bench

**Consumes:** The active `CaseRevision`, its `CoachAnalysis`, selected plan/evidence/time and existing analyze/revise callbacks. **Produces:** A coherent test-and-replay experience bound to those same objects.

- [ ] Keep the selected option, replay pitch/timeline and key failure explanation in one coherent workspace. Avoid making the coach scroll through a long report before reaching replay. Use a compact option selector supporting the actual plan count, not a fixed three-card assumption.
- [ ] Show the common test setup and real progress near the run action. Display concise results first; expand diagnostics, exact condition and seed/path on demand.
- [ ] Bind selection to the matching report and trace. Switching options or evidence cannot leave the previous plan's replay, status or revision result on screen.
- [ ] Selecting a failure opens the actual failing-input replay. Label a same-input alternative separately from a baseline generated under different conditions. Do not manufacture a decisive time or synchronized comparison unsupported by evidence.
- [ ] Make `Revise & retest` available for a valid found failure, with the existing plan limit and busy state explained. Preserve the old plan and scene/opponents/rules.
- [ ] Present the existing `RevisionRetest` result as a short original-versus-revised comparison for the same failing input. Distinguish `still-fails`, `passes-original-check` and `invalid`; show the wider batch as a separate result. Keep detailed comparator values accessible.
- [ ] Preserve an honest no-counterexample state, unstarted/unfinished actions and qualitative constraints needing coach review. A neutral status is appropriate when evidence is incomplete.
- [ ] Add meaningful regression coverage for stale selection, cancelled/failed jobs and the three retest outcomes where the redesign changes behaviour. Use actual contract-shaped fixtures, explicitly synthetic when not live.

**Verify:** Existing `TacticalTests.test.tsx`, `workflow.test.ts`, `retest.test.ts` plus browser walkthroughs of found failure, no counterexample and invalid/still-failing revision. Replay must match the saved condition, not a decorative animation.

**Milestone:** The coach can see why an option fails, replay it, revise and inspect the original-input regression without decoding a wall of technical text.

## Phase C — Practical training output and preserved supporting tools

**Consumes:** Current tested revision, actual evidence and `TrainingResources`. **Produces:** The existing validated `TrainingPlan`, with clearer delivery and session handoff.

- [ ] Keep resources compact. Once generated, prioritise the setup pitch and active drill phase; show start, rule, end and reset/rotation as concise actionable instructions.
- [ ] Show the connection between a defender variation and the tested decision cue. Do not describe the simplified drill as numerically verified by the match executor.
- [ ] Preserve requested participants/GK roles, area, focus involvement, ball ownership and total time. Generated prose must not contradict the diagram.
- [ ] Keep print/export and session start easy to find. Old practice snapshots and repetition logs remain unchanged when a future practice is generated.
- [ ] Bring notebook, brief and session log into the same visual system while preserving their workflows, source links and exports. They do not become extra mandatory steps before a new tactical case.
- [ ] Check desktop at approximately 1440 px and narrow layout at 390 px. Maintain usable touch targets, visible focus, readable labels, no page-level horizontal scrolling and reduced-motion support.

**Verify:** A09 and A12–A14 in `docs/kiro-handoff/ACCEPTANCE.md`, affected existing workflow/development tests and browser/print checks. No database reset as a repair.

## Phase D — Real AI and end-to-end verification

**Consumes:** The redesigned application and preserved server configuration. **Produces:** Reproducible acceptance evidence and concrete fixes for observed defects.

- [ ] Verify server key availability without displaying it. Reuse the existing configured provider. Missing credentials block only live calls; continue independent work and report the missing live check.
- [ ] With available credentials, exercise a right-wing ground-pass/cut-back scenario, a central midfielder under pressure, and a left-side situation using examples from `docs/kiro-handoff/examples/acceptance-scenarios.json` where applicable. Do not force a tactical winner or claim aerial-cross support.
- [ ] Check natural-language interpretation, exact board preservation, executable timing/receiving, typed rule preservation and scenario-specific advice. Fix reproduced program/validation/integration faults and add targeted tests; report model limits instead of changing outcomes for the demo.
- [ ] Exercise a real revision request with explicit constraints. Validate the model response and exact-input regression. If no live failure qualifies, use an explicitly labelled deterministic fixture for that UI path, and record that live end-to-end revision remains unverified.
- [ ] Exercise clarification, prose/board conflict, missing model, cancellation, switching case during a request, stale evidence after a drag, reload and JSON round-trip. Record whether each was live AI, recorded data or a test fixture.
- [ ] Run `npm test`, `npm run build` and `git diff --check` after changes. Update `docs/kiro-work-log.md` with actual commands/results and screenshot locations. Historical 189/203 counts are not current results.
- [ ] Leave a working local preview and a short walkthrough: input → real options → shared tests → failure replay → constrained revision/regression → practice.

**Definition of this milestone:** The actual app, not a standalone mockup, is understandable, visually coherent and integrated with real model/evidence flows. Remaining live-model or domain limitations are named precisely. Do not report user satisfaction or club validation without receiving it.

## Next release work, after the local milestone

Prepare a concrete backend deployment plan and runnable production configuration, because static `dist` cannot serve the model endpoints. Add appropriate secret handling and usage/access controls; confirm costs/target and obtain any required publication approval once the deployment is reviewable. Then verify the public app, repository/license/assets, prepare a functioning demo under three minutes and an accurate Kiro-use explanation. These are separate deliverables, not conditions to fake as complete during a frontend screenshot review.
