# Player development workbench — 24 November 2026

## Why this version exists

The previous prototype began with one hypothetical board and ended with generated coaching prose. It did not establish whether the player's recurring problem was perception, choice or execution, and a stalled action program could look like useful possession retention.

The new unit of work is a player development file: confirmed moments → testable hypotheses → a reconstructed decision → execution and counterexample evidence → a field practice → recorded repetitions. A file can exist before any tactical board or model call.

## Recorded walkthrough

Use **New case → Open recorded walkthrough**. The [recorded case](../public/data/player-development-example.json) contains six explicitly fictional observations, a genuine development review, the controlled repair below, a fresh evidence-grounded brief and a 15-minute practice for eight outfield players and one goalkeeper. Opening it creates a separate local copy. Generation metadata is retained; it is not presented as a fresh model response. No field repetitions or improvement claims are prefilled.

The development review took 9.3 seconds. The final v5 brief took 12.4 seconds and practice 45.7 seconds. These are recorded call durations, not response-time guarantees. The exported case was imported through the same validator as a user file; its current simulation evidence reproduces. A preceding brief with nonexistent citations was rejected; the final generation uses the exact permitted evidence IDs and retains its own model metadata.

## Research that shaped the implementation

- Hudl's [Norwich City academy case study](https://www.hudl.com/blog/how-analysis-drives-a-day-in-the-life-of-the-norwich-city-academy) describes coded training footage connected to individual development plans and small-group review. This informed persistent source moments, player targets and later session records.
- The FIFA Training Centre's [scanning discussion](https://www.fifatrainingcentre.com/en/environment/science-explained/high-performance/play/karl-aksum-scanning.php) motivates representative, position-specific practice. Our inference: a software exercise should preserve variable opponent cues and distinguish a visible scan from missing evidence.
- FIFA's [position-specific training methodology](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/position-specific-training/developing-players-using-position-specific-training.php) distinguishes predetermined individual execution from opposed decision situations. The ledger therefore separates observation, decision and execution rather than scoring every failed pass as a bad choice.
- FIFA's [low-block practice](https://www.fifatrainingcentre.com/en/practice/elite-sessions/in-possession/boothroyd-breaking-down-a-low-block.php) discusses different wide delivery and support options. The product does not encode crossing as a universally correct response.
- Metrica's [quick-tagging workflow](https://www.metrica-sports.com/help-center/playbase-fundamentals/quick-tagging) uses identifiable source clips. The prototype supports manual timestamps and optional local video playback. It does not claim automatic video understanding.

These sources inform the workflow. They do not validate our simulator, model recommendations or effectiveness for a club.

## Reproducible controlled repair

The [historical repair case](evidence/player-development-repair.json) is genuine model output from `deepseek-flash`, originally recorded under v3. The starting scene, facts and every opponent program were unchanged. The same 72 parameter conditions were applied to each plan before and after. The server now rejects changes to any part of an opponent record, including descriptions and step IDs. The following table recomputes those same frozen programs under the final v5 engine.

| Option | Before: shots / turnovers / stalled | After: shots / turnovers / stalled |
| --- | --- | --- |
| Low cross | 0 / 47 / 0 | 43 / 29 / 0 |
| Pass back and overlap | 0 / 24 / 0 | 0 / 72 / 0 |
| Inside cut | 0 / 24 / 0 | 0 / 72 / 0 |

Each row has 72 synthetic runs. A stall means a retained episode with a blocked applicable ball action, or no completed ball action or explicit carrier hold. Untriggered alternatives are excluded. V3 had incorrectly classified some completed carrier holds as stalls; that historical label is preserved in the old file, not treated as current evidence. V5 correctly reports zero stalls for these original guarded programs: they sometimes held rather than attempted their pass or shot. Making those actions unconditional created more shots for one option and more turnovers for the other two. The application preserves this tradeoff. Shots are attempts, not goals or calibrated probabilities.

The corrected cross executed an actual carry, pass and receiver shot. The pass-back sequence was intercepted, and the inside cut lost possession. This provides inspectable model evidence for a coaching hypothesis, not a claim that crossing is the best real-world tactic.

Reproduce without a model call: import the case, find its active revision and parent, call `buildCoachAnalysis(session, constraints, revisionId)` for each. The generation/repair metadata, frozen programs and condition seeds are saved. The original controlled repair took 91.4 seconds including one bounded correction request. The current walkthrough keeps v5 evidence and genuinely regenerated v5 brief/practice; older artifacts keep their original engine tags.

## Verification

- 172 automated tests passed, including conditional pass versus hold, failed required actions, receiving/offside diagnostics, a no-change repair through the actual client boundary, source/citation integrity and frozen practice imports. Both TypeScript checks and the production build passed; Vite reports a roughly 511 kB entry-size advisory.
- Independent review closed all material findings. A repair cannot create a new version merely by renaming plans. Historical snapshots restore after practice regeneration and engine migration, while nonexistent participants or simulation references are rejected.
- Real browser flows exercised five extracted notes, coach edits and confirmation, a source-linked AI review, reconstruction into the same case, 216 worker simulations, action-time scrubbing and counterexample replay. Two constructed QA repetitions were saved, amended and restored; the scan denominator stayed 1 assessed plus 1 unknown, while decision and execution were counted separately.
- A real combined review included six illustrative moments and two QA repetitions, disclosed its text excerpts, and correctly identified the repetitions as constructed rather than claiming player improvement. Its source list navigated to and highlighted the original repetition. Per-player unsent intake survived case changes and reload.
- Player, analysis and session views were checked at 390 and 1280 pixels. Video file selection and the operating-system download dialog were not automated; video remains a manual local attachment. No club trial has been performed.

## Product boundaries

- Observations and field assessments are supplied and confirmed by the coach. AI extraction can misinterpret notes and must remain editable.
- A reconstructed board infers positions not present in notes. It is not measured tracking or video-to-board conversion.
- Field repetitions are real entries in a local notebook; illustrative examples and synthetic rollouts remain separate sources.
- The short ground-ball engine cannot assess aerial crosses, player perception, full contact dynamics or match-winning probability. Improved program execution is not real player improvement.
- The app is a local single-user prototype. No multi-user club deployment or coach evaluation has been performed.
