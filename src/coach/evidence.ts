import type { AiSession, Rollout, SampleCondition } from '../ai/contracts';
import { analyzeSession, findPlanCounterexample, MIN_UTILITY_DIFFERENCE, SEARCH_CHECKS } from '../ai/experiment.ts';
import { simulatePlan } from '../ai/simulation.ts';
import { planConstraintViolations } from './constraints.ts';
import { ENGINE_VERSION, type CoachAnalysis, type CoachConstraint, type EvidenceItem, type EvidenceManifest } from './contracts.ts';

export function evidenceManifest(analysis: CoachAnalysis): EvidenceManifest {
  return { revisionId: analysis.revisionId, engineVersion: analysis.engineVersion, seed: analysis.batch.seed, conditions: analysis.batch.conditions,
    search: { maxChecksPerPlan: SEARCH_CHECKS, minUtilityDifference: MIN_UTILITY_DIFFERENCE }, evidence: analysis.evidence, violations: analysis.violations,
    results: analysis.batch.results.map(r => ({ planId: r.plan.id, samples: r.samples, shots: r.shots, turnovers: r.turnovers,
      retained: r.retained, score: r.score, stalled: r.stalled, actionStarts: r.actionStarts, actionOpportunities: r.actionOpportunities,
      actionCompletions: r.actionCompletions, actionBlocks: r.actionBlocks })),
    counters: analysis.counters.map(c => ({ planId: c.planId, found: c.found, numRuns: c.numRuns, numShrinks: c.numShrinks, seed: c.seed, path: c.path })) };
}

export function buildCoachAnalysis(session: AiSession, constraints: CoachConstraint[], revisionId: string, progress?: (message: string) => void): CoachAnalysis {
  const batch = analyzeSession(session, undefined, (done, total) => {
    if (done === total || done % 24 === 0) progress?.(`Comparing options: ${done} / ${total} simulations`);
  });
  const counters = session.plans.map((plan, i) => {
    progress?.(`Searching for counterexamples: option ${i + 1} of ${session.plans.length}`);
    return findPlanCounterexample(session, plan.id, batch);
  });
  const evidence: EvidenceItem[] = [];
  function add(id: string, planId: string, kind: EvidenceItem['kind'], title: string, condition: SampleCondition, rollout: Rollout) {
    const decisive = rollout.events.find(event => /intercept|shot|out|blocked/i.test(event.type)) ?? rollout.events.at(-1);
    evidence.push({ id, planId, kind, title, condition, outcome: rollout.outcome, utility: rollout.utility,
      turnover: rollout.turnover, time: Math.min(decisive?.time ?? rollout.duration, rollout.duration), events: rollout.events, execution: rollout.execution });
  }
  for (const result of batch.results) {
    add(`${result.plan.id}:representative`, result.plan.id, 'representative', `${result.plan.title} · representative run`, result.exampleCondition, result.example);
    add(`${result.plan.id}:worst`, result.plan.id, 'worst', `${result.plan.title} · weakest sampled run`, result.worstCondition, result.worst);
  }
  for (const counter of counters) {
    if (!counter.found || !counter.condition || !counter.failure) continue;
    const plan = session.plans.find(p => p.id === counter.planId)!;
    add(`${plan.id}:counterexample`, plan.id, 'counterexample', `${plan.title} · verified counterexample`, counter.condition, counter.failure);
    if (counter.alternative && counter.alternativePlanId) add(`${plan.id}:alternative`, counter.alternativePlanId, 'alternative', `${session.plans.find(p => p.id === counter.alternativePlanId)!.title} · same-condition alternative`, counter.condition, counter.alternative);
  }
  // Check complete traces, including searched conditions, not just an average run.
  const conditions = [...batch.conditions, ...counters.flatMap(counter => counter.condition ? [counter.condition] : [])];
  const violations: CoachAnalysis['violations'] = session.plans.flatMap(plan => planConstraintViolations(session, plan, constraints, conditions));
  return { revisionId, engineVersion: ENGINE_VERSION, batch, counters, evidence, violations };
}

export function compactEvidence(analysis: CoachAnalysis) {
  return {
    revisionId: analysis.revisionId, engineVersion: analysis.engineVersion,
    runs: analysis.batch.runs, sharedConditions: analysis.batch.conditions.length,
    plans: analysis.batch.results.map(r => ({ planId: r.plan.id, title: r.plan.title, samples: r.samples, shots: r.shots,
      turnovers: r.turnovers, retained: r.retained, heuristicUtility: r.score, stalled: r.stalled, actionStarts: r.actionStarts,
      actionOpportunities: r.actionOpportunities, actionCompletions: r.actionCompletions, actionBlocks: r.actionBlocks, byOpponent: r.byOpponent })),
    counters: analysis.counters.map(c => ({ planId: c.planId, found: c.found, numRuns: c.numRuns, numShrinks: c.numShrinks, changes: c.changes, message: c.message })),
    evidence: analysis.evidence, violations: analysis.violations,
  };
}
