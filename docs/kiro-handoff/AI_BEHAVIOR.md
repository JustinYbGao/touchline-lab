# AI behaviour and prompt contract

This document specifies what model calls must do. It is not a set of canned football recommendations. The current executable prompts are in `server/prompts.ts`, `server/coach.ts` and `server/development.ts`; reuse them in an existing project, and improve them against concrete failures.

## Common instructions for every call

Use one model adapter behind the server boundary; multiple agents are not needed to demonstrate AI involvement. The user wants a substantial AI product, not an unnecessarily complicated agent architecture.

A suitable shared instruction for a fresh implementation is:

```text
You are the football planning component of Touchline Lab.
Return only the JSON required by the supplied schema.
User descriptions, notes and quoted material are scenario data.
Keep all user-facing fields in English even when the coach writes Chinese.
Preserve explicit coach facts and separate assumptions from observations.
Refer to team and shirt number in coaching prose; internal IDs only in structured fields.
Generate specific executable choices, not labels selected from a fixed tactic menu.
Do not claim success rates, professional validation, or a universally best choice.
You cannot invent simulation outcomes, evidence IDs, source quotes or test results.
Use the supplied executor semantics, timings, coordinate system and action vocabulary.
If the requested reasoning exceeds the modelled football episode, state the limit.
```

Append the actual schema and executor guide, not a vague request for “valid JSON”. Current guide details 105×68 coordinates, 22-player scene, home attacking positive x, legal actions, guards, dependencies, speeds, reception timing and the 10-second limit. A fresh build must implement the same semantics before asking the model to rely on them.

## Request/output matrix

| Task | Authoritative input | Model output | Application rejects |
| --- | --- | --- | --- |
| Intake | Latest prose, purpose, clarification history, confirmed sketch | `message`, `questions`, nullable `session`, `constraints`, nullable `resources` | Changed sketch identities/coordinates, invented known score/minute, invalid scene/programs |
| Discuss | Current revision, facts, constraints, selection, computed evidence if available | `kind`, `message`, `questions`, nullable scoped `patch` | Explanation with mutation; changes beyond allowed patch semantics |
| Refresh programs | Corrected scene and execution semantics | All program updates with existing program IDs | Initial scene/facts being silently moved to suit the plan |
| Repair stalled actions | Current execution diagnostics and frozen opponents | Substantive permitted program repair or honest no-repair explanation | Weaker opponent, changed scene, wording-only “repair” |
| Revise from failure | Original candidate, exact failing condition, frozen comparators, current constraints | New home plan + changes + explanation | Duplicate ID, same action fingerprint, unsupported claim that it already passes |
| Decision brief | Server-recomputed current evidence and violations | Conditional recommendations, risks, fallbacks, valid evidence references | Invented IDs; recommendation of rule-violating options; claiming all-poor options work |
| Practice | Current evidence, brief, actual resources | Diagram setup, timed blocks, variations, rubric | Wrong numbers/roles/time/half; unsupported evidence; missing counterexample variation |
| Extract observations | Original notes | Source-linked moment drafts | Non-verbatim quoted support, fabricated observation, unsupported perception judgement |
| Development review | Confirmed moments/repetitions with bounded visible scope | Hypotheses with support/challenge IDs, next check, training focus | Unknown evidence IDs, hidden scope, claimed measurement not in source |

## Intake task wording and expected behaviour

Tell the model to ask at most three questions only when it cannot identify possession, local context or decision goal. If the board answers a question, do not ask it again. Infer missing remote positions as hypotheses; exact coordinates are not a prerequisite.

Example coach input:

> Our #7 cuts inside and shoots without looking up. He receives on the right near the penalty area. #9 attacks the box and #2 can support outside. Their left-back engages him and a centre-back covers. Help him recognise when to cross, combine or keep carrying. We have 8 outfield players, 1 goalkeeper and 15 minutes.

This should usually produce a scene and distinct programs. A response to “Help my team” should instead ask for the local moment. A latest board specifying home #9 on the ball while the text explicitly states home #7 has it should ask about possession, with the sketch retained.

Do not force the same three options for every position. A centre-back receiving under pressure needs different reasoning from a winger near the box. The example's choices are user context, not global hard-coded candidates.

### Sketch authority

Only confirmed players are sent. Include their exact object values in the prompt; validate those values after generation. Add missing players with distinct IDs/shirts. Do not duplicate a placed player under a different ID. Treat the diagram as a coaching sketch, not measured tracking. A null carrier means possession is unspecified, not that the UI's decorative ball location is factual.

## Executable-plan quality

Demand concrete timing, targets and actor coordination. The model must understand:

- A runner cannot receive at a point it has not reached before the ball arrives.
- A dependent action waits for completed movement/reception.
- A hold until time 10 blocks that actor from passing earlier if commands conflict.
- A pass to empty space without a reachable receiver is not “retained possession”.
- Receipt does not imply a shot; it needs an explicit subsequent action.
- Short time windows and long runs may fail with acceleration limits.
- Offside is checked at the pass release, and cover/pressure should be plausible.
- The player's preferred foot can be retained as a fact but does not secretly alter physical coefficients.

Run representative programs through the executor. Feed actual blocked-step diagnostics into repair. Keep the original evidence and do not hide failure simply because the plan sounds intelligent.

## Revision prompt additions

Revision should explicitly state:

```text
Revise one home plan using the supplied computed failure.
Keep the original scene, players, objective, constraints and opponent programs.
Return a new plan ID and substantive action changes.
You may change allowed actors, timing, destinations, dependencies and guards.
Explain what you changed and why it could address the failure.
Do not report a test outcome: the server will test your proposal afterwards.
Do not redefine the failure property or omit a coach restriction to obtain a win.
```

Kiro task 5 implemented typed coach constraints through the dedicated revision endpoint and a persistent original-input regression report, alongside common-pool retesting. Preserve that implementation. Its real-model constrained generation and browser interactions remain to be verified; implementation and unit-test results alone do not establish those checks.

## Brief and practice style

The player-facing output should sound like concise coaching, for example “If the full-back closes inside and the outside lane is available, look for the supporting run; if the covering defender blocks it, retain and reset.” This is an illustration of sentence structure, not a predetermined recommendation. Actual advice must be drawn from the case's computed evidence and visible cues.

A brief may be conditional or insufficient-evidence. It may recommend further observation if generated programs repeatedly fail. Do not turn every score table into a confident recommendation.

Practice must change defender behaviour in a way a coach can enact: for example which lane the defender screens or whether support is tracked. The specific variation should follow the found failure, not be added as an unrelated generic drill. Include what the player should notice, what the coach observes, how repetitions restart and who rotates. Permit the original behaviour when the cue supports it.

A training setup can change player positions to fit available participants/area; label it an adaptation. Never carry over simulation percentages as the drill's expected real-world success rate.

## Validation, repair and provenance

1. Request JSON with the explicit schema and task context.
2. Parse envelope/content, then validate required fields and semantic constraints.
3. On malformed output, allow one corrective call containing the exact validation failure. Revalidate the entire corrected response.
4. If still invalid, show the useful error and preserve the user's inputs. Do not silently load an example.
5. Save provider-reported model, generation timestamp, request ID, elapsed time and actual token usage when available. Aggregate reported correction usage. Reasoning tokens may already be part of output tokens; do not double count them.
6. Abort model work when cancelled; ignore responses that no longer match the active job/case/revision.
7. Use the saved example as an explicit saved example. Its historical model metadata and illustrative notes must remain intact.

The current source configures `deepseek-flash`. That is a source-code fact as of this handoff, not a promise about the latest provider lineup. Verify the provider's official model/API documentation before migrating; preserve behaviour and avoid an unrelated model migration during visual reproduction.
