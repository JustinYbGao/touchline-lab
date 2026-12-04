// The v2 quality rules, replayed on the SAVED results of latency-intake-pair-1 (copies in docs/kiro-handoff/review-evidence/, kept there so the type check and
// these tests also work inside the Docker build context). Local replay only: no model, no network.
import { describe, expect, it } from 'vitest';
import fast from '../docs/kiro-handoff/review-evidence/kiro-latency-intake-pair-1-fast-cell.json';
import reasoning from '../docs/kiro-handoff/review-evidence/kiro-latency-intake-pair-1-reasoning-cell.json';
import fastBrief from '../docs/kiro-handoff/review-evidence/kiro-latency-brief-pair-1-fast-cell.json';
import reasoningBrief from '../docs/kiro-handoff/review-evidence/kiro-latency-brief-pair-1-reasoning-cell.json';
import briefReviews from '../docs/kiro-handoff/review-evidence/kiro-latency-brief-pair-1-reviews.json';
import { judgeQuality, summarize, type Cell, type CellReview } from './bench-lib';
import { simulationFacts, type SimulationFacts } from '../src/coach/brief-facts';
import { frozenAnalysis, judgeBrief, judgeIntake, programFactChecks, QUALITY_RULES_V2, QUALITY_RULES_VERSION, SCENARIOS, supportedCandidateCheck, type PlanPool } from './bench-matrix';

const liveOriginal = SCENARIOS.find(s => s.id === 'live-original')!;
const pool = (planId: string, retained: number, stalled: number, samples = 48): PlanPool => ({ planId, samples, retained, stalled });
const V1_CHECKS = ['resourcesPreserved', 'carrierCorrect', 'namedPlayersPresent', 'plansDistinct', 'opponentProgramsPresent', 'noProvenImpossibleProgram', 'noConstraintViolation'];

describe('the saved results are what the run recorded (v1)', () => {
  it('both cells passed the seven v1 checks as run, and no v1 check mentions a supported candidate', () => {
    for (const cell of [fast, reasoning]) {
      expect(cell.requiredChecks).toEqual(V1_CHECKS);
      expect(cell.quality).toBe('pass');
      expect(cell.checks).not.toHaveProperty('supportedCandidate');
    }
  });
});

describe('supportedCandidate on the saved results (a rule added after seeing them)', () => {
  it('the saved FAST result has no supported candidate: all three options lost the ball in all 48 shared inputs, so it fails and the cell quality fails', () => {
    const judged = judgeIntake(liveOriginal, fast.result as Record<string, any>);
    expect(judged.checks.supportedCandidate).toBe('fail');
    expect(judged.detail.supportedCandidate).toMatchObject({ perPlan: [expect.objectContaining({ retained: 0, nonStalledRetained: 0 }), expect.objectContaining({ retained: 0 }), expect.objectContaining({ retained: 0 })] });
    expect(judgeQuality(judged.checks, judged.required)).toBe('fail');
    // every v1 check is unchanged: the new rule is the only difference
    for (const name of V1_CHECKS) expect(judged.checks[name]).toBe('pass');
  });
  it('the saved REASONING result has one: the third-player option keeps the ball without stalling in 69 of 72 shared inputs', () => {
    const judged = judgeIntake(liveOriginal, reasoning.result as Record<string, any>);
    expect(judged.checks.supportedCandidate).toBe('pass');
    expect(judged.detail.supportedCandidate).toMatchObject({ perPlan: expect.arrayContaining([expect.objectContaining({ planId: 'plan-third-player', retained: 69, stalled: 0, nonStalledRetained: 69 })]) });
    expect(judgeQuality(judged.checks, judged.required)).toBe('pass');
  });
  it('a pass is only "simulated support in the shared pool": it carries the per-plan numbers and says nothing about real football success', () => {
    const detail = judgeIntake(liveOriginal, reasoning.result as Record<string, any>).detail.supportedCandidate as { reason: string };
    expect(detail.reason).not.toMatch(/probab|likely|will succeed|real/i);
  });
  it('the rule version is named, and says it was written after pair 1 had run', () => {
    expect(QUALITY_RULES_V2).toMatch(/after latency-intake-pair-1/);
    expect(QUALITY_RULES_VERSION).toMatch(/^v3-program-facts .*after latency-brief-pair-1/);
    expect(QUALITY_RULES_VERSION).toContain(QUALITY_RULES_V2);
  });
});

describe('what the rule counts', () => {
  it('retained-but-stalled runs never satisfy it', () => {
    expect(supportedCandidateCheck('retain', 'retain', [pool('a', 24, 24), pool('b', 20, 20)], []).check).toBe('fail');
    expect(supportedCandidateCheck('retain', 'retain', [pool('a', 24, 24), pool('b', 20, 19)], []).check).toBe('pass');   // one non-stalled retained input is enough, by definition
  });
  it('a plan that violates a coach constraint does not count, even if it keeps the ball', () => {
    expect(supportedCandidateCheck('retain', 'retain', [pool('a', 40, 0), pool('b', 0, 0)], ['a']).check).toBe('fail');
    expect(supportedCandidateCheck('retain', 'retain', [pool('a', 40, 0), pool('b', 5, 0)], ['a']).check).toBe('pass');
  });
  it('an objective that drifts from the input fails, whatever the numbers', () => {
    expect(supportedCandidateCheck('retain', 'chance', [pool('a', 40, 0)], []).check).toBe('fail');
  });
  it('a chance task is NOT failed by the retention rule: the check is unchecked, with the reason, even when no plan holds the ball', () => {
    const outcome = supportedCandidateCheck(undefined, 'chance', [pool('shoot', 0, 0)], []);
    expect(outcome.check).toBe('unchecked');
    expect(outcome.detail.reason).toMatch(/no target standard/);
    expect(supportedCandidateCheck(undefined, 'retain', [pool('a', 0, 0)], []).check).toBe('unchecked');
  });
  it('an input without a written standard keeps its cell from passing (unchecked is not a pass), and a chance session replayed through the intake judge is unchecked, not failed', () => {
    const noStandard = { ...liveOriginal, requires: undefined };
    const judged = judgeIntake(noStandard, reasoning.result as Record<string, any>);
    expect(judged.checks.supportedCandidate).toBe('unchecked');
    expect(judgeQuality(judged.checks, judged.required)).toBe('unchecked');
    const chance = structuredClone(reasoning.result) as Record<string, any>;
    chance.session.objective = 'chance';
    const chanceJudged = judgeIntake(noStandard, chance);
    expect(chanceJudged.checks.supportedCandidate).toBe('unchecked');
    expect(judgeQuality(chanceJudged.checks, chanceJudged.required)).not.toBe('fail');
    expect(judgeIntake(liveOriginal, chance).checks.supportedCandidate).toBe('fail');       // asked for retention, got a chance objective
  });
  it('only live-original asks for retention so far; the other two inputs have no standard and are explicitly incomplete', () => {
    expect(SCENARIOS.map(s => [s.id, s.requires ?? null])).toEqual([['live-original', 'retain'], ['chinese-left-wing', null], ['keeper-build-out', null]]);
  });
});

describe('brief rule: a cited trace must belong to the plan it supports', () => {
  const ctx = frozenAnalysis();
  const recorded = { brief: structuredClone(ctx.revision.brief!.value) };
  it('the recorded brief passes, and swapping one cited trace for another option\'s fails', () => {
    expect(judgeBrief(recorded, ctx).checks.citedTracesMatchPlan).toBe('pass');
    const swapped = structuredClone(recorded);
    const own = swapped.brief.recommendations[0];
    const foreign = ctx.analysis.evidence.find(e => e.planId !== own.planId && e.planId !== own.fallbackPlanId)!;
    own.evidenceIds = [foreign.id];
    expect(judgeBrief(swapped, ctx).checks.citedTracesMatchPlan).toBe('fail');
    expect(judgeBrief(swapped, ctx).checks.evidenceIdsAreReal).toBe('pass');                // the id is real; it is the wrong option's
  });
});

describe('v3: what the program states is checked apart from what the model wrote', () => {
  const ctx = frozenAnalysis();
  it('the page\'s own facts for the frozen case pass every program check', () => {
    const { checks } = programFactChecks(ctx);
    expect(Object.entries(checks).filter(([, state]) => state !== 'pass')).toEqual([]);
  });
  it('program checks fail when the page leaves a stall out, states the wrong count, or shows the simulator\'s ambiguous "Number 6"', () => {
    const real = simulationFacts(ctx.revision, ctx.analysis);
    const edit = (change: (plans: SimulationFacts['plans']) => SimulationFacts['plans']): SimulationFacts => ({ ...real, plans: change(structuredClone(real.plans)) });
    const omitted = edit(plans => plans.map(item => item.planId === 'p1-turn-left' ? { ...item, stall: { status: 'none' as const, sentence: null } } : item));
    const wrongCount = edit(plans => plans.map(item => item.planId === 'p1-turn-left' ? { ...item, stall: { status: 'all' as const, sentence: 'All 23 retained runs stalled.' } } : item));
    const otherOption = edit(plans => plans.map(item => item.planId === 'p2-bounce-back' ? { ...item, stall: { status: 'all' as const, sentence: 'All 20 retained runs stalled.' } } : item));
    const ambiguous = { ...real, traces: real.traces.map((trace, index) => index === 0 ? { ...trace, summary: 'Number 6 wins the ball' } : trace) };
    expect(programFactChecks(ctx, omitted).checks['program.stall-sentence-per-option-is-exact']).toBe('fail');
    expect(programFactChecks(ctx, wrongCount).checks['program.stall-sentence-per-option-is-exact']).toBe('fail');
    expect(programFactChecks(ctx, otherOption).checks['program.stall-sentence-per-option-is-exact']).toBe('fail');       // a stall sentence on the wrong option is not disclosure
    expect(programFactChecks(ctx, ambiguous).checks['program.players-named-by-team-and-number']).toBe('fail');
    expect(programFactChecks(ctx, { ...real, status: 'stale', plans: [], traces: [] }).checks['program.facts-are-current']).toBe('fail');
  });
  it('a word match is not disclosure: "install", "no stalls" or another option\'s count do not satisfy the exact-sentence check', () => {
    const real = simulationFacts(ctx.revision, ctx.analysis);
    for (const sentence of ['Do not install this rule.', 'There were no stalls.', 'All 20 retained runs stalled.', '24 retained runs stalled.']) {
      const facts = { ...real, plans: real.plans.map(item => item.planId === 'p1-turn-left' ? { ...item, stall: { status: 'all' as const, sentence } } : item) };
      expect(programFactChecks(ctx, facts).checks['program.stall-sentence-per-option-is-exact']).toBe('fail');
    }
  });
  it('the saved AI text of pair 1 that omitted every stall passes the page\'s program checks and the three text checks, and is recorded apart', () => {
    const judged = judgeBrief((fastBrief as unknown as { result: Record<string, unknown> }).result, ctx);
    expect(judged.provenance).toMatchObject({ evidenceIdsAreReal: 'model-text', citedTracesMatchPlan: 'model-text', 'program.numbers-match-executor': 'program', 'program.stall-sentence-per-option-is-exact': 'program' });
    expect(judgeQuality(judged.checks, judged.required)).toBe('pass');
    const visible = (judged.detail as { userVisible: { programFacts: string[]; modelAdvice: { summary: string } } }).userVisible;
    expect(visible.programFacts.join('\n')).toContain('All 24 retained runs stalled.');
    expect(JSON.stringify(visible.modelAdvice)).not.toMatch(/\bstall/i);                 // the AI text is saved untouched: the program\'s sentence is not credited to the model
    expect(visible.modelAdvice).toEqual((fastBrief as unknown as { result: { brief: unknown } }).result.brief);
  });
  it('a correct facts card does not turn the AI text into a pass: with the saved AI review of that text the pair is still review-failed', () => {
    const reviews = briefReviews as unknown as CellReview[];
    const cell = (file: unknown, judge: ReturnType<typeof judgeBrief>): Cell => ({ ...(file as { summaryCell: Cell }).summaryCell, checks: judge.checks, requiredChecks: judge.required, quality: judgeQuality(judge.checks, judge.required) });
    const cells = [cell(fastBrief, judgeBrief((fastBrief as unknown as { result: Record<string, unknown> }).result, ctx)), cell(reasoningBrief, judgeBrief((reasoningBrief as unknown as { result: Record<string, unknown> }).result, ctx))];
    expect(cells.map(item => item.quality)).toEqual(['pass', 'pass']);                   // the automatic checks, program and text, all pass
    const [row] = summarize(cells, { reviews });
    expect(row).toMatchObject({ verdict: 'review-failed', meetsTarget: false, validPairs: 0 });
    expect(row.reviews.find(item => item.key.endsWith(':fast'))).toMatchObject({ status: 'fail', reasons: expect.arrayContaining(['factsAndEvidence: failed', 'stallDisclosure: failed']) });
  });
});
