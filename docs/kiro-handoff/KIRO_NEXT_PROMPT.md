# Kiro next phase — redesign the existing frontend and complete integration

**2026-11-26 continuation:** The main A–C layouts have now been implemented and D partly exercised. Use [KIRO_FINISH_PROMPT.md](KIRO_FINISH_PROMPT.md) for the remaining fixes, decision-quality checks and acceptance. This earlier brief remains the scope reference; do not restart completed phases.

You are continuing Touchline Lab in the existing `touchline-lab` project. The owner has decided to keep this codebase and use Kiro for the next development phase. **This replaces the instruction to rebuild the entire application in `touchline-lab-kiro`.** Do not switch to that specification-only folder.

Your main assignment is a substantial redesign of the frontend's information architecture, interaction states and visual composition, followed by real AI integration and end-to-end verification. Preserve the working simulation/testing/server/storage foundation and your completed task-5 changes. Speak to the owner in Chinese; all UI and generated coaching prose must be English, accepting Chinese or English inputs.

## Read first

1. `docs/kiro-handoff/START_HERE.md`
2. `docs/superpowers/plans/2026-11-25-kiro-frontend-refresh.md` — the active phased assignment
3. `.kiro/steering/product.md`, `tech.md`, `structure.md`
4. `.kiro/specs/touchline-lab/requirements.md` and `design.md` — behavioural contracts
5. `docs/kiro-work-log.md` and the update at the top of `docs/kiro-handoff/CURRENT_STATE.md`
6. `docs/kiro-handoff/VISUAL_REFERENCE.md`, `AI_BEHAVIOR.md`, `ACCEPTANCE.md`

The active phase plan controls layout changes. Old screenshots are references for football identity and functionality, not a pixel-perfect constraint. The original task list is a coverage reference; it is not an instruction to redo completed work.

## Product purpose

A football coach describes one player's decision problem and sketches positions. AI proposes situation-specific executable attacking options and opponent responses. A deterministic executor compares these under shared conditions; real property-based testing searches and shrinks a failure. The coach replays it, asks AI for a constrained revision, sees whether it fixes the original failing input and builds a useful training activity.

The signature example is a winger who always cuts inside and shoots without checking the passing/cut-back opportunity. Do not force passing to win. Train conditional choices supported by actual evidence. Preserve the Frankenstein combination: football coaching × AI programs × software testing and regression.

## Frontend direction

Implement three focused primary screens:

- **Set the situation:** large draggable board plus natural-language problem. A new visitor lands here. Keep explicit/returning routes, saved cases, clarification, carrier selection, confirmed positions and drafts. Secondary roster/context controls can use drawers. One clear generation action.
- **Test the options:** pitch-first workspace connecting the selected candidate, actual replay, failure explanation and next action. Keep common-test progress and real counts understandable. Search details, seed/path and raw diagnostics are expandable. Original-input regression is visibly distinct from average batch performance.
- **Build a practice:** setup pitch, compact resources, active phase and usable coaching cues/reset instructions. Keep print/export/session start and preserve notebook/brief/log as supporting tools.

Use a polished night-football/tactical-room style: large meaningful pitch, condensed athletic headings, dark green/charcoal, chartreuse actions, legible team markers and restrained stadium atmosphere. Reuse licensed local fonts/art where useful. Reduce competing headings, duplicated navigation and long report blocks. Layout, components and CSS can change substantially. Do not build a separate static presentation app.

New first-visit routing is a concrete change: the current code defaults to the player notebook. Correct this while retaining explicit deep links and legitimate saved view/case state. Keep all 22 players identifiable in crowded scenes without changing real coordinates to separate display labels.

## Keep the real foundations

- Main entry: `src/coach/Workbench.tsx`. Preserve one case/revision state model and its services.
- Keep the executor, shared samples, fast-check search/shrinking, evidence verification, typed coach constraints and case compatibility. If an integration test exposes a real bug, fix it narrowly with a regression test.
- Task 5 already added `src/coach/constraints.ts`, `retest.ts`, persisted regression, revision API constraint checking and a UI block. Inspect and preserve it. The owner reported 203 passing tests after that work; rerun for a new baseline instead of asserting this count yourself.
- Show distinct pending, running, cancelled/error, failure, no-counterexample and invalid states. Never fabricate a pass, live model call, failure trace, probability or improvement.
- Revision keeps the original scene/opponents/rules and candidate. Show `still-fails`, `passes-original-check` or `invalid` from the computed retest, with wider trade-offs separately. No global safety badge.
- Preserve uncommitted edits, `.env.local`, local cases/drafts and valid import/export. Do not reset files or the browser database to make a check pass.

## Execution order

1. Read current status/work log, run a fresh baseline, start the app and inspect the screens.
2. Briefly state the layout choices, then implement the shell and situation screen in the real application.
3. Implement the tactical test bench/replay/regression composition and the practice screen. Verify affected interactions after each slice.
4. Align supporting tools and check desktop/narrow/keyboard/print/reduced-motion behaviour.
5. Run real model scenarios for the winger and different positions; verify constrained revision and fix reproduced integration issues. Keep source/provenance labels accurate when using fixtures or recorded examples.
6. Run the full tests/build and a complete browser walkthrough; record actual results, screenshots, Kiro changes and unresolved limits.

Continue through the local milestone. Routine reversible edits and local tests are part of this assignment; do not stop after an audit, a plan, or every component awaiting reconfirmation. A real permission/tool blocker must be described precisely; complete independent work while it is unresolved. Missing model credentials do not prevent frontend, executor or fixture-based validation work.

The local milestone must be functional software, not only an attractive screenshot. Leave it running with concise instructions to exercise the full flow. Public deployment/submission comes next, with a concrete server/cost/access plan; do not claim static frontend output alone is a complete deployed app.

Record development in `docs/kiro-work-log.md`. Attribute the inherited Codex prototype/specifications accurately, and describe the frontend and integration work you actually perform in Kiro. No amount of cosmetic change is an official eligibility guarantee.
