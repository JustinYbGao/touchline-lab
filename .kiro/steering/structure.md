---
inclusion: always
---
# Touchline Lab — project map

Read docs/kiro-handoff/START_HERE.md first. The implementation specification is .kiro/specs/touchline-lab/{requirements,design,tasks}.md. Product UI is English; handoff instructions for the owner may be Chinese.

- src/main.tsx: mounts Workbench by default; ?mode=lab and ?mode=baseline are historical modes.
- src/coach/Workbench.tsx: route, case/revision state, async orchestration and page composition.
- src/coach/ui/: Situation/IntakeBoard, WorkflowGuide, Explore/TacticalTests, Training, Brief, PlayerFile/DevelopmentReview/SessionLog.
- src/coach/intake-board.ts: confirmed sketch contract and preservation checks.
- src/components/Pitch.tsx and playerMarkers.ts: real geometry and readable display markers.
- src/ai/contracts.ts, schema.ts, validation.ts: dynamic program types and constraints.
- src/ai/simulation.ts, experiment.ts, program.ts: execution, shared samples, counterexamples and fingerprints.
- src/coach/evidence.ts, analysis.worker.ts: evidence and coach analysis worker.
- src/coach/case.ts, contracts.ts, storage.ts: versions, artifacts, IndexedDB and validated import/export.
- src/coach/constraints.ts and retest.ts: typed rule checking and original-failure regression added by Kiro task 5.
- src/coach/development.ts, development-schema.ts: observations, repetitions and evidence scopes.
- server/: provider, local endpoints, model tasks and independent evidence grounding.
- public/fonts and public/images: bundled visual assets and font licenses.
- public/data: labelled recorded/illustrative examples.
- docs/kiro-handoff: comprehensive prompt, AI/visual guidance, acceptance, actual-state audit and reference screenshots.

Keep changes scoped to the relevant responsibility. Do not put a second state model beside the existing case/revision model, or use legacy fixed ActionKind values as the dynamic AI plan system. If new persisted fields are needed, define and validate them and preserve old-case compatibility.
