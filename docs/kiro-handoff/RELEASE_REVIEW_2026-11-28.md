# Follow-up review — 2026-11-28

This is Codex's independent review, not Kiro's implementation log. The owner has selected a password-protected judge demo with a monthly spending **target** below $10. Preparation is authorized; publication and paid resource creation have not been authorized.

## Independently checked in this review

- `npm test`: 22 files passed, 4 opt-in diagnostic files skipped; 255 tests passed, 4 skipped. The loopback server tests ran with permission rather than being omitted.
- `npm run build` and `npm run build:server`: passed. The frontend bundle size advisory remains.
- `git diff --check`: clean before this documentation update.
- Provider accounting and production worker QA were read. No additional blocking defect was established in those fixes. This review did not repeat the live model flow, browser QA, container build or cloud checks; their reported results remain attributed to Kiro.
- Two synthetic deterministic reproductions below: the original executor completes the plan, but generation admission rejects it. No provider calls were made.

## One remaining finding: synthetic defenders can cause false rejection (P2)

Location: `src/ai/diagnostics.ts`, `unopposedSession`, `contractFindings`, `assertExecutable` (approximately lines 28–46, 78–95 and 137–142 at review time).

Parking the opposing team at x=104.5 changes the conditions under which a program executes. It is not an opponent-independent execution proof. Although the original scene is preserved in storage, the synthetic scene can change guards and offside decisions. A failure in that scene is currently promoted to `impossible` and can cause an unnecessary paid correction, followed by request rejection if the program remains valid but unchanged.

| Reproduction | Original scene result | Synthetic diagnostic result |
| --- | --- | --- |
| Conditional pressure release | A defender within 8 m triggers #2's pass to #3. #3's separately scheduled pass at 0.5 s completes too. Both steps complete; possession retained. | Parking defenders makes `opponent_near` false. #2's pass is skipped; #3 never receives the ball. The second pass is classified `impossible` with `no-ball`, and `assertExecutable` throws. |
| Onside pass near the goal line | Carrier at (100,34), receiver at (104.99,34), defenders at x=104.999 near the touchlines. The current engine completes the pass; possession retained. | Parking defenders at x=104.5 creates a different offside line. The same pass is now classified `impossible` with `offside`, and `assertExecutable` throws. |

The second case is a deliberately constructed boundary case. Neither is evidence of real-match accuracy or prevalence in model output. They demonstrate that the new rejection rule is unsound relative to the application's own supported programs. The existing skipped-branch test uses an explicit dependency; it does not cover the first case's separately scheduled receiving action.

Exact inputs, original and diagnostic execution traces, rejection messages, and SHA-256 hashes of the reviewed source are in [the reproduction evidence](review-evidence/2026-11-28-diagnostic-false-rejection.json). The evidence belongs to this review, not `docs/evidence/kiro/`.

To reproduce in the existing TypeScript test harness, for each recorded case:

1. Validate `case.session` with `parseSession(case.session, 1)` and select its plan by `case.planId`.
2. Run `simulatePlan(case.session, plan, case.condition)`: `turnover` is false and every step completes.
3. Run `unopposedRun`, then `contractFindings`: an `impossible` finding appears.
4. Call `assertExecutable(case.session, [plan])`: it throws. After the fix, this last expectation must be inverted; changing the recorded input to make it pass is not a fix.

## Bounded correction

- Reject only execution-contract defects supported by the program and the engine's timing/dependency rules. A single failed rollout in a modified defensive scene cannot establish impossibility across all valid conditions.
- Preserve the selected genuinely insufficient movement-window regression. Do not solve the false positives by disabling all generation checks.
- Treat unproven or opponent-dependent failures as observed risks, labelled with the conditions actually tested. Remove claims that the pitch contains no defenders when players are merely parked elsewhere.
- Preserve legitimate guards, deliberate holds, current engine semantics and unchanged old-case imports. Avoid introducing a second simulator or a general theorem prover.
- Add the two regressions and a route test demonstrating acceptance without a corrective provider request. Reuse the existing bounded retry/accounting tests for genuinely defective output.

The reported guarded `lane_open` shot without a fallback is a possible risk-display improvement, not another required feature for this release. Likewise, the current bundle advisory does not by itself require a frontend rewrite.

## Next scope

Use [the next Kiro prompt](KIRO_JUDGE_DEMO_PROMPT.md). Fix this admission boundary, prepare the [judge-demo deployment proposal](JUDGE_DEMO_PLAN.md), and stop at a concrete release approval. Do not restart the completed accounting/QA work or broaden the product. Kiro should record its own implementation and verification when performed.
