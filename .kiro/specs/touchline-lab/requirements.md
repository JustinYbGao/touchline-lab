# Touchline Lab — Product requirements

Handoff baseline: 2026-11-25. Prepared from the working Codex prototype for subsequent Kiro development. Read [current state](../../../docs/kiro-handoff/CURRENT_STATE.md) to distinguish existing behaviour from requested hardening.

## Product purpose

Help a football coach turn one observed player decision into competing tactical hypotheses, reproducible tests and a practical decision-training activity. The coach should be able to answer: **What could the player do? Under what defensive conditions does that choice break? What should we practise next?**

Signature scenario: a winger habitually cuts inside and shoots. The coach wants them to scan for a cross or combination. The application must still allow carrying or shooting to be appropriate when conditions support it. The product tests choices; it does not automatically endorse the coach's preferred answer.

Primary context: session preparation or a match-break adjustment, using a local moment. Primary persona: coach/player-development analyst. Solo-developer scope: polished browser application, real AI, deterministic short-horizon simulation, local persistence. No club-level effectiveness claim has been established.

## Scope and priorities

| Priority | Deliverable |
| --- | --- |
| P0 — essential replica | English three-step workflow, natural language + draggable board, real AI programs, common-condition simulation, genuine fast-check search/shrinking, verified replay, visible test bench, evidence-based practice, local save/import/export |
| P1 — complete reference experience | Player notebook, conditional brief, observation extraction, source-linked development review, frozen session log, print/CSV, reliable error/cancellation states |
| P1 — hardening after baseline | Preserve and verify Kiro's original-failure regression; improve tactical executability; verify scene/constraint preservation; broader football-position acceptance |
| Separate release work | Public serving architecture, authentication/usage controls, release configuration, actual Kiro usage documentation and submission preparation |
| Outside this build | Automatic video-to-tracking, streaming match decisions, voice recognition, wearables, full-match simulation, aerial physics, trained pitch-control/xG models, club accounts/collaboration, invented player ratings |

In an existing checkout, preserve P1 features while improving P0; do not delete working supporting tools to meet the milestone order. A fresh build may deliver P0 before P1 but must report the remaining differences.

## R1 — Navigation and orientation

1. The main navigation shall expose **Set the situation**, **Test the options**, **Build a practice** in that order.
2. The application shall show a compact three-step guide with readiness/next action based on actual case state.
3. **Player notebook**, **Coaching brief**, **Session log** shall remain secondary tools, not prerequisites for typing a new situation.
4. New analysis shall open the situation intake without modifying other saved cases. An explicit `#scenario` route shall open that workflow directly. Preserve back/forward and case selection.
5. Each default view shall have one clearly identifiable next action; verbose provenance and technical detail shall use disclosures.
6. Missing prerequisites shall explain what to do next. Do not leave the user on an unexplained disabled screen.

## R2 — Text and board intake

1. The intake shall accept free-form Chinese or English prose about the player, local situation, objective, constraints and available practice resources.
2. Desktop shall place prose beside an interactive starting board. Narrow screens shall stack them without horizontal page overflow.
3. Suggested players shall be visually distinct from confirmed positions. Only explicitly placed/adopted players shall become board facts sent to AI.
4. The coach shall drag players and use arrow keys; select a home carrier; edit shirts/roles; add/remove players; adopt all positions; reset the sketch. The UI shall enforce valid team sizes and unique shirt numbers per team.
5. Moving the carrier shall move the displayed ball; removing it shall clear possession selection. A shirt number is not an internal ID.
6. Reset shall preserve prose. Drafts, prior clarification answers and the latest board shall survive refresh, navigation and temporary AI errors.
7. The first request needs a meaningful football problem. In an existing clarification, a changed board may answer a location/possession question without requiring redundant prose.
8. When a board is submitted, AI output shall preserve each supplied ID/team/shirt/role/coordinate and selected carrier. The remaining full-team positions shall be labelled assumptions.
9. If explicit prose and the sketch disagree, the app shall ask a focused clarification instead of silently moving players or selecting a different carrier.

## R3 — Situation understanding and generation

1. If possession, local context or decision goal is insufficient, AI shall ask at most three focused questions and return no fabricated completed scene.
2. If sufficient information exists, AI shall generate a reviewable scene, approximately three distinct home programs and two or three opponent programs. The current schema accepts 1–5 home and 2–4 opponent programs; a single plan has no alternative-comparison evidence.
3. The full executor scene shall contain 22 uniquely identified players, 11 per team, one GK each, valid pitch coordinates and initial home possession.
4. All user-facing generated fields shall be English. Preserve user facts even if the simulator cannot quantify them; disclose that limitation.
5. AI shall generate actions, participants, targets, timings, dependencies and guards. Rewording a fixed tactic list is not acceptable generation.
6. Facts, assumptions, unknowns and coach constraints shall be separately inspectable. Missing score/minute shall remain “Not provided”.
7. Structural and semantic validation shall reject impossible references, dependency cycles, out-of-bounds positions, illegal action/team combinations and malformed scenes before execution.

## R4 — Correction, versioning and freshness

1. Manual dragging and natural-language corrections shall produce explicit revisions while retaining the previous version.
2. Discussion shall distinguish explanation, clarification, correction and what-if. Explanation-only responses shall not mutate a scene.
3. Changes shall be scoped; unchanged players, facts and programs shall remain intact.
4. Position changes shall require applicable program refresh before testing. Old tests/briefs/practices shall not be presented as current evidence.
5. Case switching, cancellation and late async responses shall not write a response into the wrong case/revision.
6. Corrected current facts shall take precedence over historical titles or superseded intake prose.

## R5 — Deterministic execution and fair comparison

1. A frozen scene, programs, condition and engine version shall reproduce the same outcomes/events/frames.
2. The executor shall run short ground-ball possessions with real movement, possession, reception, interception, offside-at-release, ball-out and explicit action completion/blockers.
3. Replay shall render those computed frames; no hand-authored winning animation shall replace them.
4. Candidate plans shall use the same frozen condition pool and opponent programs. Report the actual run count, not a decorative large number.
5. A blocked/unstarted/unfinished action shall be visible. No applicable ball actions shall not be shown as a successful action-execution test.
6. Counts and utility shall be labelled simulation/model evidence. Shot counts mean simulated shot attempts, not goals or real scoring probability.
7. The UI shall remain responsive while the worker runs and provide actual stage/progress information and cancellation.

## R6 — Runtime property-based counterexamples

1. The application shall use actual property-based generation and shrinking, currently fast-check, to test executable tactics at runtime.
2. Search shall keep initial facts/positions fixed while varying a generated opponent program and bounded reaction delay, defensive speed and pass error.
3. A qualifying failure shall use the explicit predicate in `design.md`: a sufficient model-utility loss versus a successful baseline, or a successful alternative sufficiently better under identical conditions.
4. The final simplified input shall be re-executed and the predicate rechecked before displaying “Counterexample found”.
5. Search shall record condition, search seed, shrink path, generated inputs and accepted shrink count. These are distinct from batch runs and total internal simulation calls.
6. Accepted shrinks shall not be described as a global minimum. Bounded unsuccessful search shall not imply safety or optimality.
7. A weakest sampled run shall not be relabelled a shrunk counterexample. It has its own evidence type.
8. Model/provider errors or executor exceptions shall not be reclassified as useful tactical counterexamples.

## R7 — Visible tactical test bench

1. The page shall be titled **Tactical test bench**, with the identity **Football × software testing**.
2. Summary metrics shall use real batch runs, shared test inputs and counterexample-bearing options.
3. Option cards shall display actual counts and distinguish `Not tested`, `No counterexample found`, `Counterexample found`, and `Rule breached` when relevant.
4. The selected report shall separate coach-rule checks, action execution and counterexample search. Qualitative notes shall be marked for coach review.
5. A failure report shall appear before replay, with football outcome, input parameters, simplification information and one-click failing replay.
6. Replay shall support play/pause, reset and scrubbing; selecting failure evidence shall show its decisive moment and matching comparison/baseline if available.
7. Same-input alternatives shall be identified separately from baselines with different input conditions.
8. Technical contract, seeds, paths and provenance shall be available but collapsed by default.
9. **Run test suite** shall actually rerun computation. Do not fulfil this explicit action by returning an old in-memory result.

## R8 — AI revision and honest retest

1. Revising from a failure shall send the model the original plan, frozen situation, exact failure input and computed evidence.
2. The model shall produce a new plan ID and substantive program change. A title-only rewrite shall be rejected.
3. Scene, opponent programs, objective, and coach constraints shall stay fixed unless the coach explicitly asks for a different situation.
4. Preserve the original candidate and run the updated candidate against the shared test pool. Keep a maximum of five options under the current design.
5. Hardening target: record and rerun the old failing input after revision, alongside shared-batch results. Report `Still fails`, `Improved on this input`, or a similarly precise outcome only after computation. State any wider tradeoff.
6. Controlled repair of stalled actions shall freeze opponents and expose remaining failures; it shall not make defenders weaker to improve the score.

## R9 — Conditional coaching brief

1. Advice shall be grounded in server-recomputed evidence, not client-supplied scores or invented LLM outcomes.
2. Provide up to three useful instructions with observable use conditions, risks, avoid conditions, fallback and real evidence IDs.
3. Exclude rule-violating plans from recommendations. If all candidates fail or evidence is insufficient, state that and propose what to check next.
4. Do not equate highest average utility with a universal best action. Advice remains a coach-reviewable hypothesis.

## R10 — Practical training output

1. Accept outfield count, goalkeeper count, minutes and area; preserve resources already given during intake.
2. Generate a setup diagram, equipment, timed phases, start/end/reset/rotation rules, coach cues and defender variations.
3. Use exactly the requested participants with unique existing IDs, the focus player and actual goalkeeper roles. Phase minutes shall not exceed the requested total.
4. A found counterexample shall inform at least one variation with a valid evidence link. Without a counterexample, use other evidence and state its limits.
5. Every practice shall include separate observation, decision and execution prompts. Do not teach “always cross” irrespective of the cue.
6. A small-sided practice is an adaptation, not a verified rollout. Its diagram shall match the requested half and ball carrier; other practical feasibility remains coach-reviewed.
7. Phase selection shall change the displayed instructions. Print and session-log actions shall produce usable output.

## R11 — Notebook and development loop

1. Store player/goal and source-linked moments with original excerpt, time, cue, action, outcome and separate assessments.
2. AI extraction shall preserve verbatim source excerpts and create drafts for confirmation. Unsupported perception shall remain unknown.
3. Only confirmed observations and recorded repetitions shall ground development reviews. Cite actual support and challenge IDs; show evidence scope.
4. Editing evidence shall invalidate an old review. Unknown ratings shall not count as negative ratings or enter rated denominators.
5. **Test this moment** shall preserve source lineage and label inferred board positions as a reconstruction, not video tracking.
6. A session shall freeze its practice/version/resources and collect individual repetitions in baseline/practice/transfer phases. Later practice edits shall not rewrite it.
7. Support reviewing repetitions and CSV export. Local video playback remains local; a file must be reattached after reload if the browser no longer has it.

## R12 — Persistence, model boundary and recovery

1. Save cases and revisions locally with clear success/failure state; do not display “Saved” after a failed write.
2. Validate JSON imports and preserve provenance. A bad case shall not prevent other cases opening; provide a raw recovery backup.
3. Keys shall remain server-only. Missing credentials, timeout, invalid output and rate-limit errors shall be actionable and shall not silently switch to mock/live-looking results.
4. Saved examples shall be labelled. Keep genuine model metadata and original illustrative/source markers.
5. Model calls shall have schema and semantic validation, at most one corrective retry, timeout and cancellation. Retain actual usage, including the correction call when reported.
6. Local demo operation is sufficient for the replica. Public operation requires a real backend and cost/access controls before release.

## R13 — Visual and interaction quality

1. Preserve the night-football design and compact hierarchy in the visual reference.
2. The real interactive pitch, not a chart/dashboard wall, shall be the main visual on relevant pages.
3. Player markers shall retain stable identity. Overlapping badges may be displaced with leader lines; actual coordinates/player count must remain unchanged.
4. English labels, visible keyboard focus, keyboard player movement, sufficient contrast and reduced-motion behaviour are required.
5. Desktop and 390 px narrow layouts shall remain usable. Controls shall not overlap, disappear off-screen or depend solely on hover.
6. Technical details shall be expandable. Small visual differences are accepted; loss of task clarity, football identity or evidence truthfulness is not.

## Completion evidence

Use [ACCEPTANCE.md](../../../docs/kiro-handoff/ACCEPTANCE.md). Record actual test/build output, a complete working example, a different-position scenario, negative states and screenshots. Do not mark every Kiro task complete merely because the inherited prototype already exists. Record whether each part was inherited, verified, fixed or newly implemented.
