# Player development workbench implementation plan

> **For agentic workers:** Use subagent-driven-development for the independently scoped UI task and review. The user explicitly requests autonomous implementation without a design approval gate.

**Goal:** Connect actual coaching observations, falsifiable decision hypotheses, executable tactical tests and field repetitions in one persistent player case.

**Architecture:** Extend the existing case with an optional development notebook. Keep observed evidence separate from synthetic rollouts. AI extracts coach notes and reviews confirmed evidence; a deterministic ledger computes denominators and handles unknown assessments. Add execution diagnostics to the existing simulator and give their actual output to the AI when repairing plans.

**Tech stack:** Existing React, TypeScript, Vite, Vitest, fast-check and DeepSeek adapter. No new runtime dependency.

## Research and product decision

- [Hudl: Norwich academy workflow](https://www.hudl.com/blog/how-analysis-drives-a-day-in-the-life-of-the-norwich-city-academy) connects coded match/training moments to individual development plans and unit discussions. Adopt timestamped, player-specific evidence, not generic match reports.
- [FIFA: scanning](https://www.fifatrainingcentre.com/en/environment/science-explained/high-performance/play/karl-aksum-scanning.php) describes position-specific, representative practice and the connection between perception and action. Keep observation, decision and execution assessments separate; unknown scanning is not a failure.
- [FIFA: position-specific methodology](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/position-specific-training/developing-players-using-position-specific-training.php) distinguishes predetermined technical practice from opposed decision training. Log varying opponent cues and allow multiple appropriate answers.
- [FIFA: low-block practice](https://www.fifatrainingcentre.com/en/practice/elite-sessions/in-possession/boothroyd-breaking-down-a-low-block.php) varies early delivery, byline/cutback and support movement. Do not encode crossing as universally correct.
- [Metrica: quick tagging](https://www.metrica-sports.com/help-center/playbase-fundamentals/quick-tagging) uses source moments and playlists. Provide local video review and timestamps; this is manual observation, not claimed computer vision.
- [Metrica sample data](https://github.com/metrica-sports/sample-data) provides anonymized, synchronized tracking/events on a 105 × 68 pitch. Existing importer remains available. [StatsBomb open data](https://github.com/hudl/open-data) is useful for research but does not solve the requirement for complete measured tracking in every case. Do not silently fill missing measured players with invented observations.

Alternatives considered: (1) add more metrics to the old single scene, which still lacks an observed problem; (2) build automatic video tracking, which is a separate substantial accuracy project; (3) connect a coach's evidence, counterexample tests and training review. Implement (3), with execution diagnostics fixing a genuine defect in the existing testing loop.

## Global constraints

- All product UI and model output are English. User communication remains Chinese.
- Keep the dark Matchroom design and separate views. No crowded all-in-one dashboard.
- AI generates interpretations and tactical programs; no hardcoded preferred football answer.
- Frankenstein is executable counterexample search and replay, not a decorative label.
- Observed moments, illustrative examples and synthetic simulations must remain distinguishable.
- Unknown scanning/decision/execution assessments must be excluded from assessed denominators.
- Model outputs cite existing evidence IDs; stale reviews must not survive edits to their evidence.
- Existing cases must restore without data loss. Local video bytes never go to the AI or into JSON exports.
- Do not change the model provider, expose credentials, deploy, or claim Kiro development.

## Task 1: Evidence and session ledger (root)

Create `src/coach/development.ts`, `development.test.ts`, `development-schema.ts`, `server/development.ts`. Modify case contracts, storage, coach endpoint dispatch and client wrappers.

- [x] Implement typed observations with source, timestamp, verbatim note excerpt, cue/action/outcome and independent assessments. Extraction produces drafts; coach confirmation is explicit. Reject fabricated excerpts and malformed timestamps.
- [x] Persist a notebook under optional `CoachCase.development`; validate imports and IDs/references. Edits invalidate its AI review.
- [x] Freeze a practice snapshot when starting a field session. Log, amend and remove repetitions. Keep earlier sessions intact after practice regeneration or revision changes.
- [x] Compute confirmed-observation and practice counts separately; exclude unknowns and separate illustrative examples from match/training evidence. Export spreadsheet-safe CSV.
- [x] Model endpoints `extract-observations` and `review-development` validate input and output, use existing bounded correction/provenance/cancellation. Reviews must cite evidence and include challenges/next checks. Server computes aggregates, never trusts client totals.
- [x] Tests: exact quote validation; bad citations; unknown denominators; source separation; old-case restore; notebook export/import; frozen sessions; stale-review invalidation; CSV formula escaping.

## Task 2: Player file and field session UI (one implementation worker)

**Ownership:** `src/coach/ui/PlayerFile.tsx`, `SessionLog.tsx`, `DevelopmentReview.tsx`, `src/coach/development.css`, `Workbench.tsx`, `ui/workflow.ts`, `ui/workflow.test.ts`. Root owns all other files, especially development core/API, simulator and Explore.

**Interfaces:** Consume exported types and pure helpers from `src/coach/development.ts`; root writes these before dispatch. Use `extractObservations(notes, signal)` and `reviewDevelopment(development, signal)` from `client.ts`. `CoachCase.development` is optional, initialized using `emptyDevelopment()`. Mutations return a new notebook, used via existing Workbench `edit`/`commit`. The existing `run`, `stillCurrent`, save queue and cancellation controls govern AI calls. Existing case/revision operations remain unchanged.

- [x] Add separate hash views `#player` (Player file) and `#session` (Session log), retain four existing views. Clear sequence: observe → test → brief → practise → review. Provide meaningful welcome entry and preserve existing saved cases. Navbar defaults may remain situation when no case exists.
- [x] Player file: editable player name and development target; rich multiline notes with timestamped input example; explicit AI extract button; editable extracted draft cards; confirm or delete each; source labels, cue/action/outcome and independent observation/decision/execution judgments. No extraction request on each keystroke. Manual add must also work without AI. Show filtered list, counts and unknown assessments. Optional video file attachment uses object URL, native controls and seek-to-time buttons; revoke URLs, display reattach notice after reload. No network/video upload. Do not attempt browser filechooser automation.
- [x] AI review: enable with confirmed evidence, show hypothesis, supporting/challenging moment links, next check, player question and training focus. Selecting a source scrolls to and highlights its card. Preserve provenance. Changing inputs invalidates review; errors/cancellation retain notes.
- [x] Bridge to tactical work: an explicit “Test this moment” action sends its cue/action/outcome plus target and current focus identity into a new intake and appends a new case revision on success, linked to the observation. Mark the board as a reconstruction with inferred positions. Keep original observation and previous revisions. If AI asks clarification, expose it instead of manufacturing a scene. Case and async guards must prevent late responses overwriting another case.
- [x] Session log: start from a current generated practice (freeze it), select past sessions, show variation/cue and player question, rapid repeated entry with separate scan/decision/execution judgments including unknown, chosen action/outcome/notes. Save, edit and delete reps; field-friendly controls. Metrics per cue and session with actual denominators, never synthetic win rates. CSV export via ordinary Blob download. AI evidence review can include sessions. Provide a link back to practice if none exists.
- [x] Polish responsive layout at 390/1280 widths, English copy, keyboard labels, source distinctions, empty/error/loading states. No hidden fixtures/backdoors. Add a clearly labeled illustrative notebook action for the existing saved example, using root helper.
- [x] Verify new hash routing with focused tests; run build once interfaces are available. Commit only owned files. Write report `.superpowers/sdd/player-ui-report.md` with behavior, commands/results and known limitations.

## Task 3: Execution diagnostics and repair (root)

Modify simulator/contracts, evidence summaries, prompts, server coach discuss, Explore.

- [x] Record every home step's actual start/finish, final status and blocker. A never-started pass due to possession, guard or dependency is visible; a completion is not inferred from the text of the plan.
- [x] Derive per-plan completion/blocked-action counts and expose selected-run timeline in Explore. Provide AI with the same execution evidence so its repair is grounded.
- [x] Improve generated program guidance for runnable timing, moving targets and possession dependencies; make program refresh actually test the current programs before repair. Preserve the original revision and rerun after changes.
- [x] Tests for dependency blockage, expired movement, not-yet-owned passes, actual successful pass/shot and capture-independent diagnostics. Bump engine provenance when serialized evidence changes; retain old records as stale rather than discard.

## Task 4: Integration and verification (root + independent reviewer)

- [x] Full tests/build and independent task/final code review. Fix material findings and retest affected behavior.
- [x] Real model extraction and evidence review with mixed supporting/counter evidence, unknown scanning and execution failure. Save genuine output with source/provenance. Real repair or new tactical intake; inspect actual trace diagnostics.
- [x] Browser: create/confirm/edit observations, source navigation, AI review, moment reconstruction, start session/log/edit reps, reload persistence and responsive layout. Avoid filechooser/download wait APIs (known environment hang).
- [x] Update README/verification with measured results and explicit prototype limits. Leave runnable localhost version; no external release.
