import type { AiSession, CounterEvidence, Rollout } from '../ai/contracts.ts';
import { MIN_UTILITY_DIFFERENCE } from '../ai/experiment.ts';
import { simulatePlan } from '../ai/simulation.ts';
import { planConstraintViolations } from './constraints.ts';
import { ENGINE_VERSION, type CoachConstraint, type RevisionRetest } from './contracts.ts';

const SAME = 1e-9;
const succeeded = (rollout: Rollout) => !rollout.turnover && ['shot', 'retained'].includes(rollout.outcome);

/**
 * Replays the revised plan under exactly the original verified failing condition and applies the original
 * 0.12 utility predicate against the frozen strongest qualifying comparator. The outcome is computed from the
 * simulator, never from model prose. `session` must already contain the revised plan.
 */
export function computeRevisionRetest(session: AiSession, counter: CounterEvidence, revisedPlanId: string,
  constraints: CoachConstraint[], sourceRevisionId: string): RevisionRetest {
  const original = session.plans.find(plan => plan.id === counter.planId);
  const revised = session.plans.find(plan => plan.id === revisedPlanId);
  if (!counter.found || !counter.condition || !counter.failure) throw new Error('A verified counterexample is required for a regression retest.');
  if (!original || !revised || original.id === revised.id) throw new Error('The original and revised plans must both exist and differ.');
  const condition = counter.condition;
  const replay = simulatePlan(session, original, condition, false);
  // The stored failure must reproduce under this engine, otherwise the comparator is not trustworthy.
  if (Math.abs(replay.utility - counter.failure.utility) > SAME) throw new Error('The original failing input no longer reproduces under this engine.');

  const references = ([['baseline', counter.baseline], ['alternative', counter.alternative]] as const)
    .filter((entry): entry is readonly ['baseline' | 'alternative', Rollout] => Boolean(entry[1]))
    .filter(([, rollout]) => succeeded(rollout) && rollout.utility - replay.utility >= MIN_UTILITY_DIFFERENCE)
    .sort((a, b) => b[1].utility - a[1].utility);
  if (!references.length) throw new Error('The counterexample has no qualifying comparator to freeze.');
  const [referenceKind, reference] = references[0];

  const violations = planConstraintViolations(session, revised, constraints, [condition]).map(v => v.constraint);
  const revisedRollout = simulatePlan(session, revised, condition, false);
  const stillFails = reference.utility - revisedRollout.utility >= MIN_UTILITY_DIFFERENCE;
  return {
    sourceRevisionId, originalPlanId: original.id, revisedPlanId: revised.id, engineVersion: ENGINE_VERSION, condition,
    originalUtility: replay.utility, revisedUtility: revisedRollout.utility,
    referenceUtility: reference.utility, referenceKind, threshold: MIN_UTILITY_DIFFERENCE,
    outcome: violations.length ? 'invalid' : stillFails ? 'still-fails' : 'passes-original-check', violations,
  };
}

/** Replays stored plans to confirm a persisted retest still reproduces. Used when importing a case. */
export function retestReproduces(session: AiSession, retest: RevisionRetest) {
  const original = session.plans.find(plan => plan.id === retest.originalPlanId);
  const revised = session.plans.find(plan => plan.id === retest.revisedPlanId);
  if (!original || !revised) return false;
  const a = simulatePlan(session, original, retest.condition, false).utility;
  const b = simulatePlan(session, revised, retest.condition, false).utility;
  return Math.abs(a - retest.originalUtility) <= SAME && Math.abs(b - retest.revisedUtility) <= SAME;
}
