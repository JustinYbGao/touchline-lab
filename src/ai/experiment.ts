import * as fc from 'fast-check';
import type { AiSession, BatchOptions, BatchResult, CounterEvidence, PlanResult, Rollout, SampleCondition, TacticalPlan } from './contracts';
import { simulatePlan } from './simulation.ts';

export const DEFAULT_BATCH_OPTIONS: BatchOptions = { seed: 20261116, samplesPerOpponent: 24 };
export const SEARCH_CHECKS = 128;
export const MIN_UTILITY_DIFFERENCE = 0.12;

function prng(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function sampledCondition(opponentId: string, seed: number, opponentIndex: number, sampleIndex: number): SampleCondition {
  const sampleSeed = (seed ^ Math.imul(sampleIndex + 1, 2654435761) ^ Math.imul(opponentIndex + 1, 1597334677)) | 0;
  const random = prng(sampleSeed);
  return { opponentId, reaction: random() * 0.8, pace: 0.85 + random() * 0.25, passError: random() * 2 - 1, seed: sampleSeed };
}

export function analyzeSession(
  session: AiSession,
  options: BatchOptions = DEFAULT_BATCH_OPTIONS,
  progress?: (done: number, total: number) => void,
): BatchResult {
  const { seed, samplesPerOpponent } = options;
  if (!Number.isInteger(seed) || (seed | 0) !== seed) throw new Error('The sampling seed must be a 32-bit integer.');
  if (!Number.isInteger(samplesPerOpponent) || samplesPerOpponent < 1 || samplesPerOpponent > 256) {
    throw new Error('Each defensive program requires between 1 and 256 samples.');
  }
  if (!session.opponents.length || !session.plans.length) throw new Error('Attack or defensive programs are missing from the comparison.');
  const started = performance.now();
  const groups = session.opponents.map((opponent, index) => ({
    opponent,
    conditions: Array.from({ length: samplesPerOpponent }, (_, i) => sampledCondition(opponent.id, seed, index, i)),
  }));
  const conditions = groups.flatMap(group => group.conditions);
  const runs = conditions.length * session.plans.length;
  let completed = 0;
  progress?.(0, runs);
  const results = session.plans.map<PlanResult>(plan => {
    let shots = 0;
    let turnovers = 0;
    let retained = 0;
    let total = 0;
    let stalled = 0;
    let actionStarts = 0;
    let actionOpportunities = 0;
    let actionCompletions = 0;
    const samples: { condition: SampleCondition; utility: number }[] = [];
    const byOpponent = groups.map(({ opponent, conditions }) => {
      let opponentTurnovers = 0;
      let opponentShots = 0;
      let opponentScore = 0;
      for (const condition of conditions) {
        const rollout = simulatePlan(session, plan, condition, false);
        const actions = rollout.execution.filter(e => ['carry', 'pass', 'shoot'].includes(e.kind));
        const opportunities = actions.filter(e => e.status !== 'skipped' && e.blocker !== 'time-window');
        const completions = opportunities.filter(e => e.status === 'completed').length;
        actionStarts += opportunities.filter(e => e.startedAt !== null).length;
        actionOpportunities += opportunities.length;
        actionCompletions += completions;
        const blockedAction = completions < opportunities.length;
        const noDecision = completions === 0 && !rollout.execution.some(e => e.possessionHold);
        stalled += Number(rollout.retained && actions.length > 0 && (blockedAction || noDecision));
        shots += Number(rollout.outcome === 'shot');
        opponentShots += Number(rollout.outcome === 'shot');
        opponentTurnovers += Number(rollout.turnover);
        retained += Number(rollout.retained);
        opponentScore += rollout.utility;
        samples.push({ condition, utility: rollout.utility });
        progress?.(++completed, runs);
      }
      total += opponentScore;
      turnovers += opponentTurnovers;
      return { id: opponent.id, title: opponent.title, samples: conditions.length, shots: opponentShots, turnovers: opponentTurnovers,
        score: opponentScore / conditions.length };
    });
    const score = total / samples.length;
    const example = samples.reduce((best, next) =>
      Math.abs(next.utility - score) < Math.abs(best.utility - score) ? next : best);
    const worst = samples.reduce((best, next) => next.utility < best.utility ? next : best);
    return { plan, samples: samples.length, shots, turnovers, retained, score, stalled, actionStarts, actionOpportunities, actionCompletions,
      actionBlocks: actionOpportunities - actionCompletions, byOpponent,
      exampleCondition: example.condition, worstCondition: worst.condition,
      example: simulatePlan(session, plan, example.condition), worst: simulatePlan(session, plan, worst.condition) };
  }).sort((a, b) => b.score - a.score);
  return { results, conditions, runs, seed, elapsedMs: performance.now() - started };
}

const successful = (rollout: Rollout) => !rollout.turnover && (rollout.outcome === 'retained' || rollout.outcome === 'shot');
type Baseline = { condition: SampleCondition; rollout: Rollout };
type Advantage = { plan: TacticalPlan; rollout: Rollout };

function describeCondition(session: AiSession, condition: SampleCondition) {
  const opponent = session.opponents.find(p => p.id === condition.opponentId);
  return `“${opponent!.title}”: reaction delay ${condition.reaction.toFixed(2)} s, speed factor ${condition.pace.toFixed(2)}, lateral pass error ${condition.passError.toFixed(2)} m (seed ${condition.seed})`;
}

export function findPlanCounterexample(session: AiSession, planId: string, batch: BatchResult): CounterEvidence {
  const plan = session.plans.find(p => p.id === planId);
  if (!plan) throw new Error(`Attack plan not found: ${planId}`);
  if (!batch.conditions.length || !session.opponents.length) throw new Error('Run a batch over shared conditions before searching for counterexamples.');
  const alternatives = session.plans.filter(p => p.id !== planId);
  const variation = fc.record({
    opponentIndex: fc.integer({ min: 0, max: session.opponents.length - 1 }),
    reactionHundredths: fc.integer({ min: 0, max: 80 }),
    paceHundredthsFromNominal: fc.integer({ min: -15, max: 10 }),
    errorHundredths: fc.integer({ min: -100, max: 100 }),
  });
  type Variation = typeof variation extends fc.Arbitrary<infer V> ? V : never;

  let fallback: Baseline | undefined;
  const baselineByOpponent = new Map<string, Baseline>();
  for (const condition of batch.conditions) {
    const rollout = simulatePlan(session, plan, condition, false);
    if (!successful(rollout)) continue;
    const baseline = { condition, rollout };
    const current = baselineByOpponent.get(condition.opponentId);
    if (!current || rollout.utility > current.rollout.utility) baselineByOpponent.set(condition.opponentId, baseline);
    if (!fallback || rollout.utility > fallback.rollout.utility) fallback = baseline;
  }

  function evaluate(value: Variation, capture: boolean) {
    const { opponentIndex, reactionHundredths, paceHundredthsFromNominal, errorHundredths } = value;
    const opponentId = session.opponents[opponentIndex].id;
    const seed = (batch.seed ^ Math.imul(opponentIndex + 1, 1597334677)
      ^ Math.imul(reactionHundredths + 1, 2654435761) ^ ((paceHundredthsFromNominal + 15) << 8) ^ (errorHundredths + 100)) | 0;
    const condition = {
      opponentId, reaction: reactionHundredths / 100, pace: (100 + paceHundredthsFromNominal) / 100,
      passError: errorHundredths / 100, seed,
    };
    const failure = simulatePlan(session, plan!, condition, capture);
    const baseline = baselineByOpponent.get(opponentId) ?? fallback;
    const harmsBaseline = Boolean(baseline && baseline.rollout.utility - failure.utility >= MIN_UTILITY_DIFFERENCE);
    let alternative: Advantage | undefined;
    for (const candidate of alternatives) {
      const rollout = simulatePlan(session, candidate, condition, false);
      if (successful(rollout) && rollout.utility - failure.utility >= MIN_UTILITY_DIFFERENCE
          && (!alternative || rollout.utility > alternative.rollout.utility)) {
        alternative = { plan: candidate, rollout };
      }
    }
    return harmsBaseline || alternative ? { condition, failure, harmsBaseline, baseline, alternative } : null;
  }

  let evaluations = 0;
  let executionError: { value: unknown } | undefined;
  const property = fc.property(variation, input => {
    // Include attempted shrinks in the same evaluation budget as generated inputs.
    if (evaluations >= SEARCH_CHECKS) return true;
    evaluations++;
    try {
      return !evaluate(input, false);
    } catch (error) {
      executionError = { value: error };
      throw error;
    }
  });
  const search = fc.check(property, { seed: batch.seed, numRuns: SEARCH_CHECKS });
  if (executionError) throw executionError.value;
  const stats = { numRuns: search.numRuns, numShrinks: search.numShrinks, seed: search.seed, path: search.counterexamplePath };
  if (!search.failed || !search.counterexample) {
    return { found: false, planId, baseline: null, failure: null, alternative: null, alternativePlanId: null,
      condition: null, changes: [], ...stats, message: `No counterexample met the criteria within ${SEARCH_CHECKS} bounded search evaluations.` };
  }
  const verified = evaluate(search.counterexample[0], true);
  if (!verified) throw new Error('The shrunk counterexample no longer meets the original criteria when replayed.');
  const { condition, failure, harmsBaseline, baseline, alternative } = verified;
  const baselineReplay = baseline ? simulatePlan(session, plan, baseline.condition) : null;
  const alternativeReplay = alternative ? simulatePlan(session, alternative.plan, condition) : null;
  if ((harmsBaseline && (!baselineReplay || !successful(baselineReplay)
        || baselineReplay.utility - failure.utility < MIN_UTILITY_DIFFERENCE))
      || (alternative && (!alternativeReplay || !successful(alternativeReplay)
        || alternativeReplay.utility - failure.utility < MIN_UTILITY_DIFFERENCE))) {
    throw new Error('The baseline or alternative replay failed counterexample verification.');
  }
  const changes = [`Counterexample conditions: ${describeCondition(session, condition)}`];
  if (baseline) changes.push(`Successful baseline conditions: ${describeCondition(session, baseline.condition)}`);
  const why = [harmsBaseline ? 'The original plan scores at least 0.12 below a successful baseline' : '',
    alternative ? 'An alternative scores at least 0.12 higher under the same conditions' : ''].filter(Boolean).join('; ');
  return { found: true, planId, baseline: baselineReplay, failure, alternative: alternativeReplay,
    alternativePlanId: alternative?.plan.id ?? null, condition, changes, ...stats, message: why + '.' };
}
