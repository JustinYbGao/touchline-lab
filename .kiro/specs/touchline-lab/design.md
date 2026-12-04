# Touchline Lab — Architecture and behavioural design

Baseline: 2026-11-25. Product requirements are in [requirements.md](requirements.md). This design describes the existing architecture and calls out the few hardening targets separately. For exact current type definitions, read the named source files rather than creating incompatible parallel types.

## 1. End-to-end system

```mermaid
flowchart LR
  A[Coach text + confirmed board] --> B[Server AI + schema and semantic validation]
  B --> C[Frozen situation and action programs]
  C --> D[Worker: shared-condition simulation]
  D --> E[fast-check: search and shrink]
  E --> F[Verify the simplified failure by replay]
  F --> G[Test bench and comparative replay]
  F --> H[Server recomputes evidence]
  H --> I[AI revision or conditional advice]
  I --> C
  H --> J[AI practice adaptation]
  J --> K[Coach records repetitions]
  K --> L[Source-linked development review]
```

This loop runs on one local decision episode. Several pages expose it without requiring all details on one screen. The testing engine is both product functionality at runtime and independently unit/property-tested software; these are two different uses of testing.

## 2. Reference stack and boundaries

| Area | Current implementation | Preserve |
| --- | --- | --- |
| Web UI | React, TypeScript, Vite, lucide-react, CSS | Existing components/design; no framework migration for its own sake |
| Board | SVG, `Pitch` / `EditablePitch`, display-marker layout | Inverse SVG coordinate transform, stable identity, keyboard movement |
| Execution | Pure TypeScript `src/ai/simulation.ts` | Determinism; structured programs instead of fixed tactic names |
| Experiments | `src/ai/experiment.ts`, fast-check | Shared inputs, explicit predicate, shrinking, verified reproduction |
| Background work | `src/coach/analysis.worker.ts` | Main thread responsiveness, termination/cancellation |
| AI boundary | Node/Vite plugin in `server/plugin.ts` | Server-only key, validation, bounded correction, provenance |
| Persistence | IndexedDB case records; localStorage UI/drafts | Revision lineage, scoped drafts, recovery, validated import |
| Tests | Vitest and fast-check | Existing regressions; run both front/server TypeScript builds |

Current dependencies are pinned by `package-lock.json`; use `npm ci` for an existing checkout. Read `package.json` for exact installed versions. A fresh build may use compatible stable versions, but must reproduce semantics rather than assume a newer library changes nothing.

`src/main.tsx` mounts the current `Workbench` by default. `?mode=lab` and `?mode=baseline` retain older implementations. They are useful historical comparisons, not the product to reconstruct. In particular, `ActionKind` and fixed `cross/cutin/cutback/recycle` candidates in the old baseline must not become the new AI architecture.

## 3. Coordinates and identity

- Pitch is 105 × 68 metres. Home attacks positive x toward x=105; goal centre y=34.
- Home right wing is y>34; left wing y<34. The diagram coordinate system must agree with generation, validation and training.
- Goal mouth: x=105, y=30.34…37.66. Maximum episode: 10 seconds.
- Player: `{id, number, team, role, x, y, vx?, vy?}`. IDs are unique positive safe integers; shirts are 1–99 and unique within each team. Roles: GK/CB/FB/CM/W/ST.
- Generate 11 players per team and one GK per team. Do not identify a player by a shirt number alone.
- A complete scene has a home focus player with the ball within 1.5 m. Explicit sketch possession is stricter: preserve the chosen player's exact position and put the ball there.
- Saved scenes generated from prose have `source: 'synthetic'` and a clearly hypothetical label. Do not relabel them measured tracking.

Rendering and simulation positions are distinct concerns. If badges overlap, arrange visible labels with stable identity and leader lines to actual position dots. Do not mutate physics coordinates, remove a player, merge markers or let CSS transforms change drag maths. Use the SVG screen transform inverse to map pointer coordinates into pitch metres.

## 4. Core contracts

Authoritative files: `src/domain.ts`, `src/ai/contracts.ts`, `src/coach/contracts.ts`, `src/coach/development.ts`, `src/coach/intake-board.ts`.

```ts
type Primitive = 'move' | 'carry' | 'pass' | 'shoot' | 'press' | 'mark' | 'hold';
type Guard = 'always' | 'opponent_near' | 'opponent_far' | 'lane_open' | 'lane_blocked';
interface Point { x: number; y: number }
interface Step {
  id: string; actorId: number; kind: Primitive; target: Point;
  targetId: number | null; start: number; end: number;
  after: string | null; condition: Guard; radius: number;
}
interface TacticalPlan { id: string; title: string; summary: string; steps: Step[] }
interface SampleCondition {
  opponentId: string; reaction: number; pace: number; passError: number; seed: number;
}
```

`AiSession` contains title/brief/facts/assumptions/limitations, objective (`chance` or `retain`), scene, plans and opponents. The scene is shared by all candidates. Program IDs are unique across both sides; step IDs are unique per program. Each program has 1–20 steps. Home allows move/carry/pass/shoot/hold; away allows move/press/mark/hold because an episode ends on home losing possession.

Pass targets another teammate; mark targets an opponent; other primitives have null `targetId`. Dependency references must exist and be acyclic. Time windows are within 0–10 seconds, with `end >= start`; future/impossible timing dependencies are rejected as implemented by the validator. Shoot targets the actual away goal mouth.

`Rollout` contains frames, events, outcome, quality, turnover, retained, progress, utility, duration and per-step execution records. Execution exposes completed/not-started/unfinished/skipped, start/end times and blocker. Blockers include dependency, no-ball, guard, actor-busy, time-window, target-not-reached, possession loss, offside and pass-incomplete. A held possession is distinct from an unexecuted intended ball action.

`CoachCase` owns stable ID, purpose, prompt, active revision, revisions, discussion and resources, with an optional development notebook. `CaseRevision` owns the scene/programs/constraints and artifacts. `EvidenceManifest` records engine version, inputs, search settings, result counts, events/execution and counterexample reproduction metadata. It does not need to serialize every animation frame.

## 5. Input and clarification state

`IntakeBoardDraft` holds visible players, `placedIds` and nullable `focusId`. `IntakeBoardInput` holds only confirmed players and carrier. Starter markers are UI suggestions. Adding a marker alone need not assert its suggested coordinates; adopting or positioning does.

Reference starter points (not a mandatory formation): home #7 W (78,56), #9 ST (90,30), #2 FB (65,55); away #3 FB (83,50), #5 CB (92,38), #6 CM (75,39). No position is confirmed initially. A chosen carrier becomes confirmed. Keep numbers, role, identity and coordinates exactly when AI completes remote players.

Intake is per-case, including the new-case draft: purpose, messages, prose, board, last submitted board. A changed board can supply a follow-up answer. If no board is confirmed, omit it; do not promote faded suggestions to facts. Compare the latest board with the last submitted one to detect a genuine board-only answer.

AI returns either a session or clarification questions. No result should destroy the current draft. A complete response is validated twice where practical: server acceptance and client application. A conflict between explicit board/prose yields clarification rather than a guessed reconciliation.

## 6. Program execution

The current executor uses 0.1-second ticks, acceleration 4.65 m/s², carrying speed up to 6 m/s, off-ball 7.2 m/s, GK 5 m/s, pass speed 22 m/s and shot speed 27 m/s. These are heuristic engine constants, not calibrated player parameters. Defensive pace multiplies away speed.

- `start` is earliest eligibility; `end` is latest allowed time; `after` waits for **completion**, not merely the predecessor starting.
- A move/carry completes on reaching its target. A pass completes when its intended receiver actually receives it; an empty receiving point is a failure.
- Multiple actors may run concurrently. An actor cannot teleport between overlapping commands.
- A pass should wait for a receiver's run if needed, or target a reachable feet/lead location. Receiving does not automatically cause a shot; the next action must exist.
- Guards inspect current geometry/possession conditions. A title that says “adapt” is not adaptation without executable branching.
- Defence can press the current ball and mark moving opponents. Include coherent pressure and cover, rather than deliberately passive defenders.
- Track the ball path and moving-player interception; evaluate offside at release and the pitch boundary. End on the model's possession-ending event.
- Replay interpolates the calculated frames and keeps identity stable. A comparison timeline may outlast the failing rollout; it must not invent motion after that rollout ends.

Current utility is a deterministic heuristic of outcome, retained possession, progress and shot quality. The retained-possession objective weights retention more strongly than the chance objective. Preserve the implementation in `utilityFor` when continuing; if replacing it, version the engine and regenerate evidence rather than silently reinterpreting historical scores.

There is no physical collision solver, aerial-ball/heading model, foul model, calibrated player ability or whole-match opponent policy. Do not extrapolate the 10-second results into match win probabilities.

## 7. Batch tests and failure search

### Shared batch

Default seed is 20261116, 24 samples per opponent. For each opponent ID, derive a deterministic pool with reaction [0,0.8], pace [0.85,1.10], lateral pass error [−1,+1]. All candidates use the exact same pool.

`batchRuns = plans.length * opponents.length * samplesPerOpponent`.

For three options and three opponents this is 216. That number is an example, not a constant. `sharedInputs = opponents.length * samplesPerOpponent`. These counts exclude counterexample search and replay evaluations.

The representative run is closest to the plan's mean utility; the weakest sampled run is the minimum utility in that batch. Retain their exact conditions. Report the executed action opportunities/completions/blocks independently from football outcomes. A completed carry followed by an intercepted ball is not a successful attacking outcome.

### Exact counterexample predicate

Let `S(p,c)` simulate plan p under condition c. `ok(r)` means no turnover and outcome is `shot` or `retained`. Let δ=0.12. Select a successful baseline for p from the shared batch, preferring the same opponent program, with the best successful fallback if necessary.

```text
failure(p,c) =
    exists successful baseline b for p:
        utility(b) - utility(S(p,c)) >= 0.12
    OR
    exists another candidate q:
        ok(S(q,c)) AND utility(S(q,c)) - utility(S(p,c)) >= 0.12
```

The alternative comparison uses identical c. The baseline comparison may use different conditions and must be labelled accordingly. A qualifying counterexample need not be a turnover: it can expose a materially worse model result. Conversely, an intercepted result alone is not sufficient for this particular property if neither comparator qualifies.

fast-check searches integer representations: opponent index, reaction hundredths 0…80, pace offset −15…10, pass-error hundredths −100…100. Convert to a valid condition and derive its seed. Initial player positions and generated programs remain fixed. Search tests the property `!failure(p,c)`.

Cap the current predicate-evaluation budget at 128, including attempted shrinking. After a failure, let fast-check simplify it within that bound, then rerun the final candidate with frames and verify baseline/alternative success and the original utility gap again. Preserve errors as errors.

`numRuns` is generated property inputs; `numShrinks` is accepted shrinks. Neither is total simulation calls, and accepted shrink count does not prove minimality. Save search seed, path and exact condition, plus the frozen program/engine version needed for replay. A bounded search that finds nothing is not a proof that the tactic works.

## 8. Coach rules and evidence

Rules currently supported:

| Kind | Check |
| --- | --- |
| `avoid-action` | Reject/restrict a home player's forbidden primitive in candidate steps |
| `fixed-start` | Compare specified initial coordinates |
| `stay-behind-ball` | Inspect complete traces from batch and searched conditions; breach if the actor is ahead by more than 0.25 m in x |
| `note` | Preserve the instruction for coach review; do not claim automatic verification |

Manual sketch positions are starting facts, not automatically a rule that the player must remain still. Qualitative footedness and “look up” are not fabricated numeric constraints.

Evidence kinds: representative, worst, counterexample, alternative. IDs link advice and practice to actual traces. `buildCoachAnalysis` owns their construction. When deriving a brief or practice, the server recomputes evidence from the session rather than accepting a client-supplied score as true.

Cache results by revision and engine version. A new revision invalidates downstream artifacts. Explicit **Run test suite** bypasses cached analysis; automatic downstream brief/practice preparation may reuse current verified results. Future generation of a new candidate is not evidence that the candidate improves anything.

## 9. AI request boundary

Current routes and payload intent:

| Endpoint | Inputs | Output |
| --- | --- | --- |
| `GET /api/ai/status` | Server configuration | Provider/model/ready/message |
| `POST /api/ai/coach/intake` | prompt, purpose, bounded conversation, optional board | message, questions, nullable session, constraints, nullable resources, meta |
| `POST /api/ai/coach/discuss` | current revision context, message, mode, conversation, optional selection | explanation/clarification or validated scoped patch, meta |
| `POST /api/ai/revise` | frozen session, planId, exact condition | new plan, substantive changes, explanation, meta |
| `POST /api/ai/coach/brief` | current revision context | evidence-grounded CoachingBrief, meta |
| `POST /api/ai/coach/training` | current context, brief, resources | validated TrainingPlan, meta |
| `POST /api/ai/coach/extract-observations` | original notes | source-grounded moment drafts, meta |
| `POST /api/ai/coach/review-development` | bounded confirmed evidence | review, evidence scope, meta |

The older `/api/ai/generate` route supports the legacy AI lab and may remain. In the current service, model requests have a 180-second deadline; status checks 8 seconds; there is one corrective regeneration after schema/semantic rejection. Cancellation propagates through request/worker boundaries. The local server accepts one active generation task, limits JSON bodies and validates local origin. This is not multi-user production infrastructure.

The current model adapter calls DeepSeek `deepseek-flash`, JSON-object output with application-side schemas/validators, low reasoning effort and max 16,384 output tokens. Do not present this configuration as permanently the newest/cheapest model. Keep provider-reported model and usage metadata; verify live availability if changing models. Read [AI_BEHAVIOR.md](../../../docs/kiro-handoff/AI_BEHAVIOR.md) before editing prompts.

### Important existing revision limitation

Kiro task 5 added typed `CoachConstraint[]` transport and validation to `/api/ai/revise`, generated-action checking with the existing corrective retry, and an explicit persistent original-input regression record. `src/coach/retest.ts` replays against the frozen strongest qualifying comparator, while storage checks reproducibility. Preserve these implemented contracts and the shared-pool rerun during the frontend redesign. Real constrained model generation and browser interactions still need verification; see `docs/kiro-work-log.md` rather than the older gap description.

## 10. Practice and development model

`TrainingResources`: outfieldPlayers, goalkeepers, minutes, area. Defaults when a partially specified request requires a draft: 8 outfield, 1 GK, 15 minutes, relevant half; disclose missing defaults.

`TrainingPlan`: title/objective, setup (area/equipment/ball/players), timed blocks (organization/instructions/cues/end/reset), defender variations (change/playerQuestion/coachObservation/evidenceIds), observation rubric. Validate participant count/roles, focus inclusion, starting ball, duration, area half and evidence IDs. Free-text dimensions and practical feasibility still need coach review.

Notebook moments preserve source, quote, cue, action, outcome, time and ratings. Perception is seen/not-seen/unknown; decision appropriate/questionable/unknown; execution successful/unsuccessful/unknown. These are coach observations, not states inferred from 2D coordinates. Extracted drafts become evidence only after confirmation.

Development reviews contain hypotheses with support IDs, challenge IDs and what to check next. Current review input is bounded to recent evidence with visible scope; full records stay saved. The current scope limits include 20 moments and 40 repetitions. A changed source invalidates the old review.

Starting a practice session freezes its plan, revision, engine version and resources. Repetitions record cue/action/outcome and the three assessments. Count rated denominators separately from unknowns; preserve baseline/practice/transfer labels without claiming causal improvement from small uncontrolled samples.

## 11. Persistence and import/export

IndexedDB `touchline-coach-cases`, store `cases`, keeps validated exported-case JSON. Format is `touchline-coach-case`, version 1, engineVersion and case. Limits: 8,000,000 bytes/case, 200 revisions and 1,000 messages. Development currently allows 200 moments, 50 sessions, 200 repetitions/session and 1,000 repetitions overall.

Persist UI view/selection and drafts separately from case records. Serialize saves so an older write cannot overwrite newer state. Do not label a failed save successful. Validate imported types, IDs, lineage, references and current-engine evidence; reject stale/tampered manifests rather than using their counts. Keep old-engine artifacts labelled historical and require recomputation for current claims.

A malformed local case is skipped with a warning, its raw JSON retained for recovery, and other cases remain usable. Copying the repository does not copy the browser's IndexedDB. Offer explicit JSON export/import. Do not persist local video bytes or API keys in case exports.

## 12. Release boundary

The local Vite plugin handles both dev and preview APIs. `npm run build` creates frontend assets; simply hosting `dist/` does not run the model endpoints. For a public release, choose a server/edge architecture that hosts those endpoints, keeps credentials server-only and implements per-user/session usage controls and cancellation. Treat deployment as distinct work and record its actual checks.

No new tracking provider, cloud database, multi-agent framework or 3D engine is necessary to reproduce this product. Introduce one only to solve an evidenced requirement.
