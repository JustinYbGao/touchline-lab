# Acceptance and demonstration guide

These checks establish product parity and truthful behaviour. They do not establish professional coaching effectiveness or calibrated match prediction. The existing tests provide a starting point; browser verification must exercise the actual current interface.

Use `examples/coach-input.json` for a repeatable intake request and `examples/acceptance-scenarios.json` for varied prose. Generated plans may differ across model calls. Assert behaviour and data invariants, not a predetermined winner or exact LLM sentence.

## A01 — A new coach can begin

Open `/#scenario` in a new analysis. The coach sees a clear prose field, optional draggable board and one build action. The main path is situation → tests → practice. Supporting tools do not block starting. A saved example is explicitly labelled; no animation implies a model call is occurring when it is not.

Pass: a new user can identify where to describe the problem, set positions and submit without reading technical documentation.

## A02 — The board is authoritative input

Use the supplied right-wing input, confirm all six positions and choose home #7 as carrier. Move home #7 to a different valid point before submitting. Verify generated home #7, #9, #2 and away #3/#5/#6 retain exact ID, team, shirt, role and the latest coordinates; the ball stays with #7. Remaining positions are assumptions.

Also verify: untouched suggested positions are not submitted as facts; resetting board leaves prose; removing the carrier clears possession; duplicate shirts and invalid coordinates are rejected; arrow-key movement works.

Failure examples: AI improves a plan by moving a coach-placed defender; a player is duplicated under a new ID; a stale sketch from another case is submitted.

## A03 — Clarification and conflicts preserve work

Submit “Help my team.” Receive focused questions and no invented complete scenario. Answer partly with a board change. Previous text/answers survive. Submit a deliberate possession conflict between prose and confirmed carrier; receive a question about the conflict, not an arbitrary silent choice. Reload during clarification; draft and board remain.

## A04 — A different position really changes the problem

Use the central-midfielder scenario in the JSON examples. The focus and generated actions should reflect receiving under pressure, support and retention. No fixed right-wing scene or automatic “cross” answer may appear. Verify same-schema legal execution and English output with Chinese input too.

Pass is not “the model always picks the objectively best choice”; it is distinct scenario-specific executable proposals with honest assumptions.

## A05 — Every comparison is computed fairly

Run the suite. Verify batch count = actual options × actual opponents × samples per opponent, and shared input count = opponents × samples. Every option uses the same inputs. Rerun a frozen case and reproduce outcomes. Compare reported action execution with the executor trace.

Test a plan with intended but unfinished actions and a hold-only fixture with no applicable ball actions. Neither may be shown as a fully successful attacking sequence merely because possession remains.

## A06 — The counterexample is real

Use a source fixture or a saved case that actually yields a qualifying failure. Select that option. The report shows a real condition, generated inputs, accepted shrinks, and a qualifying utility relation to a successful baseline or successful same-input alternative. Replay the exact final shrunk condition and re-evaluate the predicate.

Check that a baseline's different input is disclosed; a same-input comparison must share all condition fields. A weakest batch sample alone does not count as a shrunk counterexample. The reproduction details expose the seed/path and actual predicate.

## A07 — Negative testing states stay honest

Use the hold-only fixture in `src/coach/ui/TacticalTests.test.tsx` or another legitimate no-counterexample session. Verify “No counterexample found”, bounded-search explanation and no safe/optimal/all-passed claim. Render missing search evidence separately as not tested. Show qualitative notes as coach-reviewed, not automatically met.

Explicitly rerun from “Run test suite” and verify computation is invoked instead of returning a cached result. Do not fake progress percentages using timers.

## A08 — Revision is tested, not trusted

Select a found counterexample and request revision. Verify the original scene/opponents/facts and intended constraints remain fixed, the original candidate survives, and the new candidate has a substantive changed program. Rerun the shared batch.

For the implemented Task 5 regression feature, verify the original failing condition and comparator are saved and the revised plan is evaluated against that exact check. Preserve it through the frontend redesign. Include a revision whose mean improves but original failure persists: the interface must say it still fails that check. Reject title-only changes and rule violations. Passing one original check cannot become a universal safety badge.

If the real model returns a poor revision, that is a valid product result. Preserve and explain it instead of changing the simulation to make it win.

## A09 — A coach can run the practice

Request 8 outfield players, 1 GK, 15 minutes in the right half. Verify unique existing participant IDs, actual GK role, focus involvement, ball at focus, requested half and total time ≤15. Every phase states who starts, what defenders do, how it ends and how to reset/rotate.

When a counterexample exists, at least one variation cites it and turns its failure condition into an observable defender cue. Observation/decision/execution are separate. The setup is labelled an adaptation, not a simulated rollout. Phase clicking, printing and session-log navigation work.

## A10 — Failure and cancellation do not lose the case

Exercise missing key, invalid model output after the bounded retry, timeout/cancel and an unavailable provider. Inputs and saved case survive; errors do not load a hidden fake success. Late responses from a cancelled task cannot change a newly selected case. The saved walkthrough still works as a saved walkthrough.

## A11 — Corrections invalidate stale evidence

After analysis, move a defender or change a stated constraint. Save a new revision, mark relevant programs/results stale and refresh/test before showing current advice. Switching to a historical version preserves its lineage. Changing practice resources invalidates only the affected generated practice, without erasing the original observation history.

## A12 — Visual quality and marker integrity

Inspect desktop around 1440 px and narrow around 390 px. No horizontal page overflow, clipped actions or hidden key states. Check the navigation, intake, cards, failing input and replay. Switch options, scrub the timeline and inspect a crowded area. All players retain identity; displaced badges point to actual positions. Editable drag geometry remains correct.

Check keyboard focus, arrow-key dragging and reduced motion. Typography, colours and pitch framing should match the visual reference without copying stale screenshot labels or hard-coding screenshot numbers.

## A13 — Development records remain evidence

Create or load illustrative moments; keep their illustrative label. Extract notes and confirm selected drafts. Unknown perception stays unknown. Review citations resolve to actual observations; changing a source invalidates the review.

Start a practice session, log repetitions in baseline/practice/transfer, and then regenerate a future practice. The old session's plan remains frozen. Unknown ratings do not inflate failures or the rated denominator. CSV/JSON export contains the actual records. Reconstructed boards are visibly hypothetical; local video is not described as automatic tracking.

## A14 — Persistence and imports are safe for the user's work

Reload and restore the selected case, draft and current version. Export a case and import it again with validated IDs/lineage/artifacts. Reject a tampered evidence manifest instead of trusting its counts. A malformed stored record should be recoverable as raw backup and should not stop another case opening. At storage limits, show a useful error and preserve the last valid save.

## A15 — Build and source of truth

Run `npm test`, `npm run build` and `git diff --check`. Report the actual result and any material warning. Use current screenshots and a real walkthrough to demonstrate UI checks. Clearly label live AI, recorded AI and unit-test fixtures. Document which work was inherited from the prototype and which Kiro performed.

## Compact three-minute demonstration

This is a suggested sequence, not a script that assumes a specific live model outcome. Rehearse with a saved, labelled case so network latency does not consume the demonstration; show live generation separately if it fits.

| Time | Action | Visible point |
| --- | --- | --- |
| 0:00–0:25 | State the winger's habit; show prose and drag a defender | Real coach problem and precise shared input |
| 0:25–0:45 | Build or openly load the saved situation; inspect facts/assumptions | AI produced executable options, not invented observations |
| 0:45–1:10 | Run tests and select an option | Shared conditions, actual counts, explicit test status |
| 1:10–1:40 | Open the found failure and replay comparison | Software testing searches, shrinks and reproduces a football failure |
| 1:40–2:05 | Show conditional alternative or a previously computed, labelled revision | The evidence changes what the coach would test next; no guaranteed fix claim |
| 2:05–2:40 | Open practice and its counterexample-linked defender variation | Testing becomes a concrete training exercise |
| 2:40–2:55 | Record one repetition or show the rubric; close with the technical combination | Observation, decision and execution stay separate |

Suggested explanation: “We treat a tactical choice like a program under test. AI proposes the move; property-based testing looks for the defensive input that breaks its claim. The coach can replay that failure and turn it into a variation on the training pitch.”

Avoid showing a spinner while claiming hundreds of tests completed. Avoid saying the model knows the match's optimal decision. If using an older saved example, preserve its provenance and do not imply it just came from the live model.

## Verification record template

For each Kiro milestone, record: date, affected requirements/tasks, inherited/changed/new modules, commands and exact result, live versus recorded scenarios, browser checks, known failures and next action. Leave unchecked items explicitly unverified. A successful local demo does not prove public deployment, real-video reconstruction or professional coaching effectiveness.
