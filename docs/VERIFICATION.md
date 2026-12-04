# Coach decision workflow — 2026-11-22

- Implemented the English Situation → Explore options → Coaching brief → Training workflow on the existing Matchroom design. First use is empty; the genuine older example is an explicit action. Cases, versions, conversations, resources, annotations and compact evidence manifests persist locally.
- **112 tests / 13 files pass**, including partial corrections, semantic program freshness, branch-aware Undo, shared-condition replay provenance, candidate filtering with strict legacy imports, resource/area/ball checks, evidence-bound advice, short and long clarification turns, malformed import recovery, sequential saves and UI selection. Frontend/server TypeScript and production bundling pass. Independent core and integration reviews approved after the recorded findings were fixed.
- Real `deepseek-flash` calls: intake **87,396 ms**, targeted correction **30,665 ms**, evidence-grounded brief **33,208 ms**, practice **54,913 ms**. Provider usage and request IDs are preserved in [the importable live case](evidence/coach-workflow-live.json). This is a synthetic football example, not a club dataset.
- The correction changed away #6's assignment from doubling #7 to screening #10 in the relevant defensive programs. Starting positions and every home program remained byte-for-byte unchanged. The actual action diff is retained alongside the corrected fact.
- Corrected case: **216 simulations / 72 shared conditions**, three candidate plans, and a verified counterexample for each (9, 5 and 5 shrink steps). All three had **0 attempted shots**; turnover counts were **47/72, 24/72 and 24/72**. The model brief explicitly returned **insufficient-evidence** and conditional rehearsal instructions; no winning tactic or real success probability is claimed.
- The model generated **8 outfield participants + 1 goalkeeper**, a right-half practice diagram, **3 + 5 + 5 + 2 = 15 minutes**, explicit starts/resets/rotations, four defensive variations and separate observation/decision/execution checks. A byline recovery variation cites the verified low-cross counterexample. Reduced training remains an adaptation, not a numerically validated 9-player simulation.
- Browser checks: imported the actual generated case, displayed the full practice with nine distinct participants, followed source evidence to its exact replay, preserved annotations across views and Undo, restored the original brief after changing only training resources, and flagged the 15-minute practice as stale when resources changed to 12 minutes. Test-only review notes/checkbox were reset afterwards.
- A **real browser-initiated AI revision** produced a fourth option, “Quick outlet to 2 before pressure arrives,” and re-ran **288 simulations over the same 72 conditions**. It still produced no shots and increased turnovers to **62/72**. The UI retained those measured results instead of claiming an improvement; Undo restored the previously generated brief/practice. This additional browser revision is preserved in the local case history, not in the earlier two-version evidence file.
- Responsive browser checks at 390px and 1280px found no horizontal overflow; the temporary viewport was reset. The actual generated practice, its nine participants and its unchecked review state survived a browser reload. The earlier player-number visibility fixes remain covered.
- No Kiro usage, remote deployment, club evaluation or calibrated match prediction is claimed. AI-assisted prototype implementation continues locally as the user requested. Live model calls in this test took about 31–87 seconds each; this is preparation/interval review, not an instant sideline assistant.

# Player visibility fix — 2026-11-17

- Reproduced the reported disappearance in plan C's representative replay at 2.6 seconds: all 22 players existed, but home 9 / away 3 and home 11 / away 4 were only 0.0112m and 0.0128m apart. The `mark` primitive targeted the opponent's centre, and SVG draw order completely covered the earlier badge.
- Marking now aims for a heuristic 1.2m stand-off on the approach side, using the existing acceleration-limited movement. An initially coincident pair separates toward the pitch interior. This is not a general body-collision solver or a calibrated football model.
- Crowded number badges are separated in the display, with leader lines and dots showing exact positions. The ball stays at its actual position. Frame coordinates and exported trajectories are not modified by badge layout. Focus captions are behind the number badges; dragging preserves the grab offset.
- **89 tests / 10 files passed**, along with frontend/server TypeScript checks, the production build and whitespace checks. Regression failures were observed before the fixes for centre-seeking marking, coincident boundary positions, overlapping badges and annotation layering.
- Replayed all 216 runs over the saved example's 72 shared conditions: **11,590 frames**, 22 distinct players per frame, no number-badge overlaps or ball/badge overlaps. Captured and score-only execution matched for every run. [Machine-readable verification](evidence/player-overlap-check.json) records the options, new metrics and affected pairs, now approximately 1.215m apart.
- Browser inspection confirmed all 22 numbers remain distinguishable at the reported time. On the editable board, clicking an offset badge kept its actual position; a 30px × 20px drag moved the player by the corresponding 7.091m × 4.727m without adding the badge offset. The temporary board was reset after the check. No new model calls were needed.

Exports now identify `touchline-program-executor-v2`. The same saved early-cross program scores 57.1656/100 with 50 shots and 22 turnovers under v2; the other two programs still score 10.0. These changes come from corrected marking semantics, not an AI revision or evidence of improved real-world tactics. The results below are historical v1 results (available at commit `21bbe18`) and should be reproduced with that engine version.

# AI demo verification — 2026-11-16

## Matchroom layout update

- Implemented the selected dark Matchroom mock as four hash-routed views: Scenario, Compare, Stress test and Training. The original AI, simulation, search and export contracts are unchanged; session state persists across view changes.
- All **80 tests / 8 files** and the production build passed. Browser checks covered plan switching, playback, back navigation, worker counterexample search, training, input invalidation and recovery links. At 1487px, 1280px and 390px, persistent controls remained reachable and the document had no horizontal overflow.
- An isolated temporary localhost server used the existing English revision recording to test revision/retest UI and simulated wait/error cases without making paid model requests. Cancel worked; mobile revision and error notices became visible and focused. Exact-counter score 0.0 → 15.0 and batch mean 38.0 → 10.0 remained separately reported. This was UI verification using recorded data, not a new AI result.
- Independent review found mobile feedback issues: the progress/Cancel notice could be above the Revise or Scenario buttons. The fixes reveal the single existing notice for explicit user operations and on error, while leaving automatic transitions quiet. Browser inspection confirmed mobile revision and generation visibility; generation could be cancelled after navigating to Compare.
- A fresh final-code reload had no new browser errors. Visual evidence, accepted differences from the illustration and responsive checks are recorded in [`design-qa.md`](../design-qa.md).

## English interface update

- Both the AI workbench and rule-based demo now use English for navigation, controls, status/error messages, scenario descriptions, replay events, counterexamples and training feedback. Document language is `en`. Generation and revision instructions require English user-facing prose even when the coach supplies another language.
- The default sample is an explicitly labelled English translation of the [original DeepSeek generation](evidence/deepseek-right-wing-generation.json). Model metadata, player positions, action parameters, objectives and seeds are unchanged. Recomputing both versions reproduced the same 216-run metrics, trajectories and counterexample. `translatedFrom` is retained in JSON exports.
- A fresh [English generation check](evidence/english-generation-check.json) completed in 59,113 ms with entirely English text. Its three generated candidates each lost possession in all 72 trials. This unsuccessful output is preserved; it did not replace the previously verified default plans during the language change.
- A live browser revision returned English text in 43,703 ms. The UI correctly distinguished improved counterexample utility (0 → 0.15) from a worse batch mean (0.3795626 → 0.1). Training feedback, changed actions and numerical verdicts were English. [English revision evidence](evidence/english-revision-check.json) records that result without claiming a tactical improvement across the batch.
- The 6,658,176-byte exported experiment contained no Chinese text and preserved translation provenance. Independent execution reproduced its batch conditions, full results and before/after replay traces exactly.
- **80 tests in 8 files passed**, including four new English parser regressions observed failing before implementation. They cover the default brief, negated actions/possession priority, a back pass as an alternative to a cross, and a positive alternative after an exclusion. Existing Chinese parser behavior still passes. Frontend/server TypeScript checks and production build passed.
- Browser checks found no Chinese text in the rendered AI workbench, expanded facts/assumptions/events, revision or training, or the rule-based demo. The English “Prioritize possession” shortcut excluded cutting inside and changed the objective correctly. At 390px and 1280px, page width matched viewport width with no horizontal overflow. No browser warning/error logs were recorded; the temporary viewport override was reset and the English tab retained.

## Current provider: DeepSeek Flash

- Local readiness succeeded against the configured DeepSeek account. Actual generation and revision metadata both returned `deepseek-flash` from `DeepSeek API`.
- The provider switch passed **76 tests in 8 files**, frontend/server TypeScript checks, the production build and whitespace checks. Independent review of `d76983f..2184d53` found no material issues. Active request/body cancellation and timeout regressions now exercise the HTTP adapter; the older subprocess gap below is historical.
- After replacing the saved generation, all five affected client tests and a fresh frontend/server production build passed; the exported generation and revision also passed the semantic validators and independent numerical reproduction described below.
- `.env.local` is Git-ignored. An in-process comparison confirmed the actual configured key is absent from built assets, without printing the key.

| Recorded request | Elapsed | Input tokens | Output tokens | Cached input | Reasoning tokens, included in output | Calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Right-wing generation | 74,530 ms | 2,670 | 15,161 | 2,432 | 11,276 | 1 |
| Evidence-based revision | 23,554 ms | 7,298 | 3,973 | 1,408 | 3,327 | 1 |

These are individual observed calls, not a latency or model-quality benchmark. A preceding live browser generation also succeeded in approximately 62 seconds, but the page refreshed during its revision; no completed revision or reproducible artifact is claimed for that interrupted attempt. The recorded generation above was saved through the localhost API, then loaded through the browser's explicitly labelled saved-example control.

### Reproducible football result

- Generation produced 22 players, three attack programs and three opponent programs. The initial batch ran **216 simulations over 72 shared conditions**. The early-cross plan scored 37.9563/100, with 33 shots and 39 turnovers; both other plans scored 10.0 with no shots. All outcomes are retained, including weak candidates.
- Browser counterexample search found and reverified a failure after four shrinks, path `0:0:0:0:0`. The fixed condition was `def_left_double`, reaction 0, pace 1, pass error 0, seed -1070122308. The original early-cross program was intercepted.
- A real browser revision changed the executable program: release at 0.1 seconds instead of waiting until 1.4 seconds, target 9's current receiving position, and an earlier dependent shot. The scene and opponent programs remained identical.
- Retesting ran **288 simulations over the same 72 conditions**, including all three original plans. The original counterexample improved from intercepted / utility 0 to shot / utility 0.8357296703. Batch score rose 37.9563 → 76.0495; shots 33 → 67, turnovers 39 → 5. This is evidence about this simplified simulator, not real match success rates.
- The UI displayed actual provider/model/token counters, the separate AI rationale and computed verdict, changed steps, and before/after playback through the final 1.4-second frame. Selecting the revision in the training question returned the independently computed 83.6 score under that counterexample.
- The browser exported a **4,767,615-byte JSON** containing generation, revision, counters, programs, shared conditions and traces. Independent execution from that export reproduced the complete batch results, the counterexample (including shrinking metadata), and both replay traces exactly. The final browser had no recorded warning/error logs, and the result screenshot and tab were retained.

The [original saved generation](evidence/deepseek-right-wing-generation.json) is the genuine DeepSeek response; the default [display sample](../public/data/ai-example.json) now contains its labelled English translation. [DeepSeek feedback evidence](evidence/deepseek-right-wing-feedback.json) preserves the response and revision metadata, fixed condition and measured results. Reproduce it by running `analyzeSession` on its session, appending `revision.revision.plan`, then rerunning with its `batchOptions`; use `simulatePlan` with the recorded counterexample condition. No new model call is needed.

Historical local-CLI generation is preserved separately in [its original artifact](evidence/legacy-cli-right-wing-generation.json), and the older feedback record points there. Its model metadata was not relabelled.

---

# Preserved local-CLI AI verification — 2026-11-16

## Automated and independent review

- Fresh `npm test`: **55 tests passed in 7 files**.
- Fresh `npm run build`: frontend and server TypeScript checks and Vite production bundle passed.
- `git diff --check`: clean at code completion.
- Independent core review passed after fixing a tackle sweep in the remainder of a pass-reception tick. Integration review of `a6b9ee7..db01fd9` returned spec PASS and code quality APPROVED, with no critical or important findings.
- Minor review gap retained: automated cancellation coverage exercises an already-aborted request, not an active subprocess that ignores SIGTERM. The active termination/cleanup code was reviewed; browser cancellation was also observed. A controlled subprocess regression remains useful follow-up coverage.

Coverage includes generated-program validation, sequential ownership/pass reception, dynamic guards and opponent programs, swept interceptions, offside, same-condition sampling, shrinking/reverification, server request boundaries and recomputed revision evidence, semantic plan changes, incremental revisions and condition-pool integrity. These checks verify implementation, not football validity.

## Real model and numerical evidence

The authenticated local model CLI acted as a local bridge to cloud inference with `gpt-6.1-sol`. No API response was substituted by a canned plan after a failed live call.

- Right-wing natural-language generation: 22 players, 3 attack programs and 2 opponent programs in **124,707 ms**. The exact response is saved with provenance in `docs/evidence/legacy-cli-right-wing-generation.json`.
- Initial batch: 144 simulations, 48 shared conditions. The early-cross candidate scored 25.0, with 13 shot attempts, 21 turnovers and 14 retained possessions.
- First real revision: **44,489 ms**. The exact counterexample remained unsuccessful (intercepted → incomplete, utility 0 → 0). Common-batch average rose 25.0 → 27.9 while turnovers rose 21 → 27. This is not labelled a repaired counterexample.
- A second real feedback revision: **46,490 ms**. The model changed 7's short carry, the pass timing and 9's receiving position. Exact counterexample: incomplete → shot, utility 0 → 0.6876. On the same 48 conditions, mean score 27.9 → 73.1, shot attempts 17 → 47, turnovers 27 → 1.
- These are outcomes under a simplified, uncalibrated numerical model. They are not real match probabilities or evidence that a professional club would benefit.

Both genuine revision responses, metadata, conditions and measured comparisons are recorded in [right-wing feedback evidence](evidence/right-wing-feedback.json). Reproduction starts with the saved generation and appends each recorded revision plan in order, without changing the scene or opponent programs. Use `analyzeSession` with seed 20261116 and 24 samples per opponent, and `simulatePlan` with each recorded condition. No new model call is needed to recompute these results.

## Browser verification

Observed through the desktop computer-use tools against http://127.0.0.1:5173/, rather than claimed as an automated browser CI suite.

- Saved generation is explicitly labelled as a recorded real AI response. Loading it recomputes the batch without a fresh generation call.
- Editing to a new left-wing scenario cleared the old board/results; cancelling a live generation returned the UI to a usable state without restoring stale analysis.
- A full new left-wing prompt completed in **120 seconds** through the browser. The generated facts retained minute 70, score 0–1, focus 11, right-foot description, 3 staying back, and the retention objective. Exact positions and the third player were separately disclosed as assumptions.
- New attack programs used 11/8/10 and a stationary 3, distinct from the saved right-wing case. The browser computed 144 runs over 48 shared conditions.
- Runtime search found and shrank an actual failure of the return-pass/third-player plan: 3 shrinks, path `0:1:1:1`, condition seed 560502531. The success baseline retained possession; the failure was intercepted.
- Live browser revision completed in **53,969 ms**, then recomputed 192 runs over the identical 48 conditions. The original return-pass plan was intercepted under the counterexample (0.0); the revised 11→8→10→6 plan retained possession (68.0). Batch average 34.0 → 36.8; turnovers 24/48 → 22/48.
- AI rationale remains verbatim and is labelled as generated before retesting; the actual computed verdict is separate. The model's cloud execution through the local CLI is explicit.
- The training choice selected the generated revision and revealed its actual same-condition outcome. Playback advanced from 0 to 10 seconds, and the comparison timeline reached the final numerical frame. Opening the revision selected that candidate on the main board.
- JSON export downloaded a real 7,446,893-byte file with the original/active sessions, model metadata, conditions, counterexample and revision. Read-back confirmed format `touchline-ai-experiment-v1`, 22 players, focus 11, minute 70, score 0–1, retention objective and four current plans.
- Independent execution from the exported generation and revision reproduced every batch condition/score and the before/after counterexample utilities exactly. Player 3 stayed at the initial coordinates in every revised replay frame.
- Compact reproduction data is preserved in [left-wing browser feedback](evidence/left-wing-browser-feedback.json); append its revision plan to its generated session and run the recorded batch options/condition.
- Responsive checks at 390px and 1280px reported document width equal to viewport width, with no horizontal overflow. Temporary viewport override was reset before handoff.
- No browser warning/error logs were recorded during the final live flow. Main workbench and retest screenshots were saved, and the actual tab was marked as the deliverable.

The remaining baseline record below describes the earlier rule-based page at `?mode=baseline`, not the default AI workbench.

---

# Preserved rule-baseline verification — 2026-11-16

## Automated

- `npm test`: 22 tests pass in three files.
- `npm run build`: TypeScript check and Vite production bundle pass.
- `git diff --cached --check`: no whitespace errors.
- Exported JSON was downloaded through the interface and read back: schema 1, 22 players, 864 batch rollouts, original case ID and seed present.

Core coverage includes fixed-seed comparison, equal condition sets, legal plans, swept interception, direct-recipient offside, finite frames, speed/acceleration, boundary braking and runoff, held-fullback replay, genuine fast-check counterexamples and no-alternative behavior.

Interface logic tests cover Chinese exclusions, unsupported instructions, fullback constraints, actual replay timestamps and retrieving an evaluated training action outside the top three recommendations.

## Browser checks

Performed through browser automation tools on the local Vite app; these are observed interaction checks, not a claim of a Playwright CI suite.

- Initial synthetic scenario runs and displays three distinct action families and 864 computed comparisons.
- The blocked-cross scenario changes the preferred family to cut-in, with different measured outcomes.
- Runtime search finds and shrinks a defender-position variation. The selected cross is intercepted while an alternate cutback yields a shot attempt.
- Playback advances actual frame positions and event messages; timeline can reach the final reception event.
- The counterexample opens a decision drill, which labels feedback as model evidence pending coach review.
- Choosing 回做 when outside the top three opens its actual recycle replay, visibly labelled as a training inspection, not a different recommended action.
- Metrica's real anonymous snapshot loads with source attribution, 22 players, focus #10 and unknown score.
- Dragging a player invalidates old results and marks a hypothetical branch. Re-running changes metrics.
- “不要内切但可以传中，优先保住球权” excludes cut-in and evaluates only the requested cross family.
- At 390px width the page has no horizontal overflow; scene switching and instruction execution remain available.
- JSON export creates an actual file with scenario, parameters, results and provenance.

## Independent review

Core review found and fixed two issues: hardcoded fullback behavior during direct replay, and boundary clipping bypassing acceleration limits. Re-review passed 12 focused core tests and exact comparison of 54 analysis traces plus both counterexample traces with the alternate fullback setting.

Whole-demo review found and fixed one training routing issue: an action outside the top three previously opened another action's replay. The failing regression was observed before fixing it, and the corrected path was verified in the browser. Final spec-compliance and code-quality verdicts both passed.

## Limits

This verifies software behavior, not football validity or improved real-world player decisions. Coach testing, calibrated success probabilities, live LLM integration and video reconstruction remain outside this demo. Model execution times displayed by the app describe that run on this machine, not a universal performance guarantee.
