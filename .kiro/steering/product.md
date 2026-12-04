---
inclusion: always
---
# Touchline Lab — product guardrails

**Latest release review, 2026-11-29:** The goalkeeper correction is complete and independently verified (282 tests pass, 4 skips, both builds). Follow the rewritten `docs/kiro-handoff/KIRO_JUDGE_DEMO_PROMPT.md` and `SELF_HOSTED_RELEASE_REVIEW_2026-11-29.md`: only fix the live verifier's premature deadline and make rollback restore a clean prior release with its retained image, then regenerate the archive. Do not repeat the earlier goalkeeper or Fly assignments below. Docker/Caddy/hosted acceptance remains pending and actual deployment requires the concrete release authorization.

**Latest server state, 2026-11-29:** The owner's existing Hong Kong server was inspected: Ubuntu 24.04, 2 vCPU/2 GB RAM, Docker/Compose and Caddy. The owner explicitly authorized retiring the old B2B and DormChef sites; their application services and hostname routes are disabled, while DNS, files and PostgreSQL are preserved. Use `docs/kiro-handoff/SELF_HOSTED_DEMO_PLAN.md` for backups, observed capacity and the pending Touchline hostname/renewal checks. Touchline deployment remains unperformed and unauthorized; Fly provisioning/account/remote-builder tasks are superseded. Preserve the judge scope, budget target and outstanding code-review fixes.

**Latest review, 2026-11-28 (271-test candidate):** The prior guard/offside admission cases are fixed and the Fly template/runbook exist. Use the newest note in `docs/kiro-handoff/KIRO_JUDGE_DEMO_PROMPT.md` and `JUDGE_RELEASE_REVIEW_2026-11-28.md`: correct the exact goalkeeper speed-bound counterexample (engine carry 6 m/s versus diagnostic 5 m/s), add its coverage, and reconcile the small release-note/packaging differences. Preserve existing implementation. The judge-demo scope and budget target are chosen; paid hosting and publication still need the concrete release authorization. Older phase paragraphs below do not reopen completed tasks.

**Current phase, 2026-11-28 follow-up:** Continue with `docs/kiro-handoff/KIRO_JUDGE_DEMO_PROMPT.md`, `RELEASE_REVIEW_2026-11-28.md` and `JUDGE_DEMO_PLAN.md`. The prior three repairs are complete; independent checks passed 255 tests with 4 diagnostic skips and both builds. Correct the reproduced generation false rejections caused by moving defenders and changing guards/offside. Then prepare a password-protected judge demo with the owner's selected monthly target below $10. Fly.io single-instance hosting is a proposal, not authorization to create resources. Preserve completed accounting/QA work and old imports; do not restart the frontend redesign or publish without the concrete release decision.

**Current phase, 2026-11-26:** A–C's main frontend changes are implemented; full acceptance and phase D remain partial. Continue with `docs/kiro-handoff/KIRO_FINISH_PROMPT.md` and the review in `REVIEW_2026-11-26.md`: fix responsive clipping, diagnose poor program execution, verify constraint handling through the full route and complete browser acceptance. Do not restart the earlier broad redesign. Implementation remains Kiro's responsibility.

**Latest owner direction, 2026-11-25:** Continue Kiro development in this existing `touchline-lab` checkout. The next phase is a substantial frontend interaction/visual redesign, then real AI and end-to-end integration checks. The separate `touchline-lab-kiro` full-rebuild route is no longer selected. Read `docs/kiro-handoff/KIRO_NEXT_PROMPT.md` and `docs/superpowers/plans/2026-11-25-kiro-frontend-refresh.md`. Preserve existing work, the engine/server/storage foundation and Kiro's completed task-5 patch.

The original prototype/specifications were prepared with AI assistance before the Kiro phase. Kiro's subsequent work is recorded in docs/kiro-work-log.md. Read docs/kiro-handoff/START_HERE.md and .kiro/specs/touchline-lab/ for behavioural contracts; the active frontend phase plan supersedes older layout restrictions and task priorities.

## Product

Build a football coach's local decision-training tool. Main workflow: Set the situation → Test the options → Build a practice. Player notebook, Coaching brief and Session log are supporting tools. Accept Chinese/English natural language; all product UI and generated coaching prose are English. Discuss implementation with the owner in Chinese.

The signature problem is a winger who cuts inside and shoots without noticing a crossing opportunity. Train recognition of changing cues; do not force crossing or any other fixed action to win. Support other pitch positions. No automatic video tracking, whole-match prediction or real-time wearables is required.

## Non-negotiable combination

AI interprets the coach's problem and generates executable attacking and defensive programs. Deterministic code simulates frozen programs under shared conditions. Runtime property-based testing searches and shrinks a failing input, then verifies the failure by replay. AI uses that computed evidence to revise choices and design practice. Keep Football × software testing visible in the product.

Do not replace this loop with canned recommendations, random animation, a chatbot, fake metrics or an impressive label. The model proposes programs; code calculates results. A bounded search finding no counterexample is not proof of safety. A new revision or better mean score is not proof that the original failing input is fixed.

## User experience

Text and a draggable starting board are complementary input. Only placed/adopted markers are facts; preserve exact coach-sketched identities and coordinates. Ask when explicit text/board facts conflict. Keep drafts, previous answers and cases. Show assumptions separately from known facts.

Develop the premium night-football style: dark green/charcoal, chartreuse actions, condensed display type, real pitch, shirt numbers and restrained stadium light. Keep primary screens concise and use disclosures for detailed provenance. Substantial layout/component/style changes are allowed in this phase. Preserve clarity, football identity and real evidence; the historical screenshots are not a pixel-matching requirement.

## Integrity and scope

Keep coach facts, constraints and opponents frozen during a controlled revision. Preserve originals and retest. Kiro task 5 implemented explicit old-input regression records and typed constraints in the dedicated revision endpoint. Preserve that work and verify real-model behaviour and browser integration; historical gap descriptions do not mean it must be reimplemented.

The engine is an uncalibrated short ground-ball model. Simulated shot counts are not goals or match probabilities. Do not infer actual player gaze from 2D coordinates. Practice diagrams are adaptations, not verified rollouts. Keep observation, decision and execution assessments separate; unknown is not failure.

Preserve existing source/uncommitted work when continuing this checkout. Do not rebuild merely to change framework. Recorded examples remain labelled with original provenance. Maintain accurate records of Kiro's actual subsequent contributions.
