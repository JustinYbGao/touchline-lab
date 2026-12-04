import { describe, expect, it } from 'vitest';
import { deliveredKind, judgeQuality, judgeReview, median, pairOrder, REQUIRED_REVIEW_ITEMS, summarize, type Cell, type CellReview, type Check, type ReviewerKind, type ReviewStatus } from './bench-lib';

const cell = (over: Partial<Cell>): Cell => ({ cell: 'a', task: 'intake', mode: 'reasoning', order: 0, expected: 'session', requestOk: true, delivered: true,
  checks: { resourcesPreserved: 'pass', carrierCorrect: 'pass' }, requiredChecks: ['resourcesPreserved', 'carrierCorrect'], quality: 'pass', totalMs: 100_000,
  providerMs: [100_000], attempts: [], corrected: false, tokens: { input: 10, output: 100, reasoning: 90 }, unreceiptedAttempts: 0, estimatedTokens: 0, ...over });
/** A review of one cell. Every required item gets `status`, except the ones named in `only`. */
const reviewOf = (c: Pick<Cell, 'cell' | 'task' | 'mode'>, status: ReviewStatus, kind: ReviewerKind = 'human-coach', only: Record<string, ReviewStatus> = {}): CellReview => ({
  cell: c.cell, task: c.task, mode: c.mode, reviewer: { kind, name: kind === 'ai' ? 'Kiro' : 'Coach' }, reviewedAt: '2026-11-30T00:00:00Z', basis: ['test'],
  items: REQUIRED_REVIEW_ITEMS[c.task].map(id => ({ id, status: only[id] ?? status })) });
const reviewAll = (cells: Cell[], status: ReviewStatus, kind: ReviewerKind = 'human-coach') => cells.map(c => reviewOf(c, status, kind));
const pair = (reasoning: Partial<Cell>, fast: Partial<Cell>, id = 'a') => [cell({ cell: id, mode: 'reasoning', ...reasoning }), cell({ cell: id, mode: 'fast', ...fast })];

/** The judgement that was used before this fix, kept ONLY to show that the three probes below fooled it. */
function legacyMeetsTarget(cells: { mode: string; status: 'ok' | 'failed' | 'refused' | 'clarification'; totalMs: number }[]) {
  const side = (mode: string) => cells.filter(c => c.mode === mode);
  const failed = (mode: string) => side(mode).filter(c => c.status === 'failed' || c.status === 'refused').length;
  const r = median(side('reasoning').map(c => c.totalMs)); const f = median(side('fast').map(c => c.totalMs));
  const reduction = r && f !== null ? (1 - f / r) * 100 : null;
  return reduction !== null && reduction >= 30 && failed('fast') <= failed('reasoning');
}

describe('three probes that used to be judged as a speed-up', () => {
  const clarificationInsteadOfTactics = pair({}, { delivered: deliveredKind('session', true, 'clarification'), quality: 'unchecked', checks: {}, totalMs: 1_000 });
  const bothFail = pair({ requestOk: false, delivered: false, quality: 'unchecked', checks: {}, totalMs: 100_000 }, { requestOk: false, delivered: false, quality: 'unchecked', checks: {}, totalMs: 1_000 });
  const qualityFails = pair({}, { totalMs: 1_000, checks: { resourcesPreserved: 'fail', carrierCorrect: 'pass' }, quality: judgeQuality({ resourcesPreserved: 'fail', carrierCorrect: 'pass' }, ['resourcesPreserved', 'carrierCorrect']) });

  it('the old rule called all three a 99% speed-up that meets the target (so the probes do detect the defect)', () => {
    expect(legacyMeetsTarget([{ mode: 'reasoning', status: 'ok', totalMs: 100_000 }, { mode: 'fast', status: 'clarification', totalMs: 1_000 }])).toBe(true);
    expect(legacyMeetsTarget([{ mode: 'reasoning', status: 'failed', totalMs: 100_000 }, { mode: 'fast', status: 'failed', totalMs: 1_000 }])).toBe(true);
    expect(legacyMeetsTarget([{ mode: 'reasoning', status: 'ok', totalMs: 100_000 }, { mode: 'fast', status: 'ok', totalMs: 1_000 }])).toBe(true);
  });
  it('1. a clarification where tactics were required is not delivery, so there is nothing to compare', () => {
    expect(clarificationInsteadOfTactics[1].delivered).toBe(false);
    const [row] = summarize(clarificationInsteadOfTactics, { reviews: reviewAll(clarificationInsteadOfTactics, 'pass') });
    expect(row).toMatchObject({ validPairs: 0, verdict: 'cannot-judge', meetsTarget: false });
    expect(row.comparable.reductionPct).toBeNull();
    expect(row.notComparable.fastPairsNotValid).toBe(1);
  });
  it('2. both modes failing is cannot-judge, not a speed-up, whatever the times', () => {
    const [row] = summarize(bothFail, { reviews: reviewAll(bothFail, 'pass') });
    expect(row).toMatchObject({ validPairs: 0, verdict: 'cannot-judge', meetsTarget: false });
    expect(row.reasoning.medianTotalMsAllAttempts).toBe(100_000);      // the time is still reported, as a cost, not as a result
    expect(row.fast.notDelivered).toBe(1);
  });
  it('3. a fast result that fails a quality check is excluded from the comparable time', () => {
    expect(qualityFails[1].quality).toBe('fail');
    const [row] = summarize(qualityFails, { reviews: reviewAll(qualityFails, 'pass') });
    expect(row).toMatchObject({ validPairs: 0, verdict: 'cannot-judge', meetsTarget: false });
    expect(row.fast.qualityFail).toBe(1);
  });
});

describe('quality judgement', () => {
  const judge = (checks: Record<string, Check>, required: string[]) => judgeQuality(checks, required);
  it('passes only when every required check passed', () => { expect(judge({ a: 'pass', b: 'pass' }, ['a', 'b'])).toBe('pass'); });
  it('a failed check fails, a missing or unchecked required check never passes, and n/a does not satisfy a required check', () => {
    expect(judge({ a: 'pass', b: 'fail' }, ['a', 'b'])).toBe('fail');
    expect(judge({ a: 'pass' }, ['a', 'b'])).toBe('unchecked');
    expect(judge({ a: 'pass', b: 'unchecked' }, ['a', 'b'])).toBe('unchecked');
    expect(judge({ a: 'pass', b: 'n/a' }, ['a', 'b'])).toBe('unchecked');
    expect(judge({}, [])).toBe('pass');                                // an input with no required checks has nothing to fail; the manual review still applies
  });
  it('delivery means the kind of result the input was designed to produce', () => {
    expect(deliveredKind('session', true, 'session')).toBe(true);
    expect(deliveredKind('session', true, 'clarification')).toBe(false);
    expect(deliveredKind('clarification', true, 'clarification')).toBe(true);     // a deliberately conflicting input is meant to be answered by a question
    expect(deliveredKind('clarification', true, 'session')).toBe(false);
    expect(deliveredKind('artifact', true, 'artifact')).toBe(true);
    expect(deliveredKind('session', false, 'session')).toBe(false);
  });
});

describe('verdict', () => {
  it('compares time only over valid pairs, and reports invalid pairs next to it', () => {
    const cells = [...pair({ totalMs: 200_000 }, { totalMs: 100_000 }, 'ok'), ...pair({ totalMs: 50_000 }, { totalMs: 1_000, delivered: false, quality: 'unchecked' }, 'bad')];
    const [row] = summarize(cells, { reviews: reviewAll(cells, 'pass') });
    expect(row).toMatchObject({ pairs: 2, validPairs: 1, comparable: { medianMsReasoning: 200_000, medianMsFast: 100_000, reductionPct: 50 }, notComparable: { fastPairsNotValid: 1, reasoningPairsNotValid: 0 } });
    expect(row.reasoning.medianTotalMsAllAttempts).toBe(125_000);        // all attempts: a separate, labelled figure
  });
  it('a 50% faster valid pair is only pending until the review has passed', () => {
    const cells = pair({ totalMs: 200_000 }, { totalMs: 100_000 });
    expect(summarize(cells)[0]).toMatchObject({ verdict: 'pending-manual-review', meetsTarget: false });
    expect(summarize(cells, { reviews: reviewAll(cells, 'pass') })[0]).toMatchObject({ verdict: 'met', meetsTarget: true });
  });
  it('under 30% is not met, and fast failing more pairs than the reasoning mode is not met even when faster', () => {
    expect(summarize(pair({ totalMs: 100_000 }, { totalMs: 80_000 }), { reviews: reviewAll(pair({ totalMs: 100_000 }, { totalMs: 80_000 }), 'pass') })[0].verdict).toBe('not-met');
    const cells = [...pair({ totalMs: 200_000 }, { totalMs: 100_000 }, 'a'), ...pair({}, { delivered: false, quality: 'unchecked' }, 'b')];
    expect(summarize(cells, { reviews: reviewAll(cells, 'pass') })[0]).toMatchObject({ verdict: 'not-met', meetsTarget: false });
  });
  it('counts a corrected run with its time, keeps unknown receipts visible and never reports them as zero', () => {
    const [row] = summarize(pair({ totalMs: 200_000, corrected: true, unreceiptedAttempts: 1, estimatedTokens: 50_000 }, { totalMs: 90_000 }));
    expect(row.reasoning).toMatchObject({ corrected: 1, unreceiptedAttempts: 1, estimatedTokensForUnreceipted: 50_000 });
    expect(row.fast).toMatchObject({ unreceiptedAttempts: 0, estimatedTokensForUnreceipted: 0 });
  });
  it('pairs only the same fixed input in both modes, and never reports a tail from a small sample', () => {
    const [row] = summarize([cell({ cell: 'x', mode: 'fast' }), cell({ cell: 'y', mode: 'reasoning' })]);
    expect(row.pairs).toBe(0);
    expect(summarize(pair({}, {}), { reviews: reviewAll(pair({}, {}), 'pass') })[0].tail).toMatch(/not reported: 1 valid pair/);
  });
  it('uses the median, and alternates which mode goes first', () => {
    expect(median([30, 10, 20])).toBe(20); expect(median([10, 20, 30, 50])).toBe(25); expect(median([])).toBeNull();
    expect([0, 1, 2, 3].map(i => pairOrder(i)[0])).toEqual(['fast', 'reasoning', 'fast', 'reasoning']);
  });
});

/** The verdict rule used before this fix, kept ONLY to show that a finished-but-failed review was reported as a speed-up. */
const legacyVerdict = (cells: Cell[], manualReviewDone: boolean) => {
  const valid = cells.filter(c => c.delivered && c.quality === 'pass');
  const ms = (mode: string) => median(valid.filter(c => c.mode === mode).map(c => c.totalMs));
  const r = ms('reasoning'); const f = ms('fast');
  const reduction = r && f !== null ? (1 - f / r) * 100 : null;
  return reduction !== null && reduction >= 30 ? (manualReviewDone ? 'met' : 'pending-manual-review') : 'not-met';
};

describe('a review that failed, is pending or was done by an AI', () => {
  const cells = pair({ totalMs: 63_231 }, { totalMs: 14_890 });
  const [reasoningCell, fastCell] = cells;
  const fastFailsReview = [reviewOf(reasoningCell, 'pass', 'human-coach'), reviewOf(fastCell, 'pass', 'human-coach', { tacticalPlausibility: 'fail' })];

  it('REGRESSION: the old rule reported "met" for a pair whose fast review failed, because it could only be told "review done"', () => {
    expect(legacyVerdict(cells, true)).toBe('met');
  });
  it('a failed fast review removes the pair from the comparison: no comparable time, review-failed, never met', () => {
    const [row] = summarize(cells, { reviews: fastFailsReview });
    expect(row).toMatchObject({ verdict: 'review-failed', meetsTarget: false, validPairs: 0, autoValidPairs: 1 });
    expect(row.comparable.reductionPct).toBeNull();
    expect(row.notComparable).toMatchObject({ fastPairsNotValid: 1, reasoningPairsNotValid: 0 });
    expect(row.pairStates).toEqual([{ cell: 'a', state: 'review-failed', reasoningReview: 'pass', fastReview: 'fail' }]);
  });
  it('the automatic time difference is still reported, labelled descriptive, and is not the comparable figure', () => {
    const [row] = summarize(cells, { reviews: fastFailsReview });
    expect(row.autoComparable).toMatchObject({ medianMsReasoning: 63_231, medianMsFast: 14_890, reductionPct: 76.5 });
    expect(row.autoComparable.basis).toMatch(/DESCRIPTIVE ONLY/);
  });
  it('a failed review fails even when the failing item is not one of the required ones', () => {
    const review = { ...reviewOf(fastCell, 'pass'), items: [...reviewOf(fastCell, 'pass').items, { id: 'extra', status: 'fail' as const }] };
    expect(judgeReview(review, 'intake').status).toBe('fail');
  });
  it('no review, a pending item, a not-run item or a missing required item is pending, never a pass', () => {
    expect(judgeReview(undefined, 'intake').status).toBe('pending');
    for (const status of ['pending', 'not-run'] as const) expect(judgeReview(reviewOf(fastCell, 'pass', 'ai', { stallDisclosure: status }), 'intake').status).toBe('pending');
    const missing = reviewOf(fastCell, 'pass'); missing.items = missing.items.slice(1);
    expect(judgeReview(missing, 'intake')).toMatchObject({ status: 'pending', reasons: [expect.stringContaining('missing')] });
    expect(summarize(cells, { reviews: [reviewOf(reasoningCell, 'pass')] })[0].verdict).toBe('pending-manual-review');
  });
  it('a finished review is not a passed review: a review with every item failed or pending cannot lead to "met"', () => {
    for (const status of ['fail', 'pending', 'not-run'] as const) expect(summarize(cells, { reviews: reviewAll(cells, status) })[0].meetsTarget).toBe(false);
  });
  it('an unreviewed training is not "training passed": an intake review with a not-run training item is still a pass for intake, and the item stays not-run', () => {
    const review = { ...reviewOf(fastCell, 'pass', 'ai'), items: [...reviewOf(fastCell, 'pass', 'ai').items, { id: 'trainingUsability', status: 'not-run' as const }] };
    expect(judgeReview(review, 'intake').status).toBe('pass');
    expect(judgeReview(review, 'training')).toMatchObject({ status: 'pending' });            // the same review is nowhere near enough for a training cell
  });
  it('an AI review can pass the pair but is never recorded as a coach review: the verdict stays pending-coach-review and humanCoachReview says not done', () => {
    const [row] = summarize(cells, { reviews: reviewAll(cells, 'pass', 'ai') });
    expect(row).toMatchObject({ verdict: 'pending-coach-review', meetsTarget: false, validPairs: 1 });
    expect(row.humanCoachReview).toMatch(/^not done/);
    expect(row.reviews.map(r => r.reviewer?.kind)).toEqual(['ai', 'ai']);
  });
  it('one coach and one AI review are not enough for met; two coach reviews are', () => {
    expect(summarize(cells, { reviews: [reviewOf(reasoningCell, 'pass', 'human-coach'), reviewOf(fastCell, 'pass', 'ai')] })[0].verdict).toBe('pending-coach-review');
    expect(summarize(cells, { reviews: reviewAll(cells, 'pass', 'human-coach') })[0]).toMatchObject({ verdict: 'met', humanCoachReview: 'done' });
  });
  it('a review attaches to its own cell only: another input or mode does not satisfy it', () => {
    const other = { ...reviewOf(fastCell, 'pass'), cell: 'other' };
    expect(summarize(cells, { reviews: [other, reviewOf(reasoningCell, 'pass')] })[0].verdict).toBe('pending-manual-review');
    expect(() => summarize(cells, { reviews: [reviewOf(fastCell, 'pass'), reviewOf(fastCell, 'fail')] })).toThrow(/Two reviews/);
  });
  it('a review that lists an item twice is refused rather than averaged', () => {
    const doubled = reviewOf(fastCell, 'pass'); doubled.items.push({ ...doubled.items[0] });
    expect(() => judgeReview(doubled, 'intake')).toThrow(/twice/);
  });
});
