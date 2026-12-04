// Tests of the after-review conclusion, plus an on-demand writer.
//   POST_REVIEW_DIR=docs/evidence/kiro/bench/<run> npx vitest run qa/post-review.test.ts
// writes <dir>/post-review.json (exclusive create: an existing file is never replaced) from <dir>/cells/*.json and <dir>/reviews.json. Local files only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import fast from '../docs/kiro-handoff/review-evidence/kiro-latency-intake-pair-1-fast-cell.json';
import reasoning from '../docs/kiro-handoff/review-evidence/kiro-latency-intake-pair-1-reasoning-cell.json';
import { REQUIRED_REVIEW_ITEMS, type CellReview, type ReviewStatus } from './bench-lib';
import { QUALITY_RULES_VERSION } from './bench-matrix';
import { buildPostReview, type SavedCell } from './post-review';

const sha = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files = [fast, reasoning] as unknown as SavedCell[];
const review = (mode: 'fast' | 'reasoning', status: ReviewStatus, kind: 'ai' | 'human-coach' = 'ai'): CellReview => ({
  cell: 'live-original', task: 'intake', mode, reviewer: { kind, name: 'test' }, reviewedAt: '2026-11-30T00:00:00Z', basis: ['test'],
  items: REQUIRED_REVIEW_ITEMS.intake.map(id => ({ id, status })) });

describe('the after-review conclusion for the saved pair', () => {
  it('reproduces the wrong conclusion first: with only "review finished" known, the as-run numbers say 76.5% faster; with the fast review failed they do not', () => {
    const failedFast = [review('reasoning', 'pass'), { ...review('fast', 'pass'), items: review('fast', 'pass').items.map(item => item.id === 'tacticalPlausibility' ? { ...item, status: 'fail' as const } : item) }];
    const post = buildPostReview({ runId: 'x', cellFiles: files, reviews: failedFast, originals: {} });
    expect(post.asRunPlusReviews[0].autoComparable.reductionPct).toBe(76.5);              // descriptive: still reported
    expect(post.asRunPlusReviews[0]).toMatchObject({ verdict: 'review-failed', meetsTarget: false, validPairs: 0 });
    expect(post.asRunPlusReviews[0].comparable.reductionPct).toBeNull();
  });
  it('with the v2 rule applied to the saved results the fast cell fails its automatic quality, so the pair is not even sent to review', () => {
    const post = buildPostReview({ runId: 'x', cellFiles: files, reviews: [review('reasoning', 'pass'), review('fast', 'pass')], originals: {} });
    expect(post.retroactiveV2PlusReviews[0]).toMatchObject({ verdict: 'cannot-judge', meetsTarget: false, validPairs: 0, autoValidPairs: 0 });
    expect(post.conclusion.speedUpProven).toBe(false);
  });
  it('says plainly when every review is an AI review and that no practice was generated', () => {
    const post = buildPostReview({ runId: 'x', cellFiles: files, reviews: [review('reasoning', 'pass'), review('fast', 'pass')], originals: {} });
    expect(post.conclusion.reviewerKinds).toEqual(['ai']);
    expect(post.conclusion.humanCoachReview).toMatch(/^not done/);
    expect(post.conclusion.trainingUsability).toMatch(/^not run/);
    expect(post.asRunPlusReviews[0].humanCoachReview).toMatch(/^not done/);
  });
  it('even a passing AI review of both cells under the as-run rules stops at pending-coach-review, never met', () => {
    const post = buildPostReview({ runId: 'x', cellFiles: files, reviews: [review('reasoning', 'pass'), review('fast', 'pass')], originals: {} });
    expect(post.asRunPlusReviews[0]).toMatchObject({ verdict: 'pending-coach-review', meetsTarget: false });
  });
  it('leaves the saved cells as they were: building the conclusion does not change its inputs', () => {
    const before = JSON.stringify(files);
    buildPostReview({ runId: 'x', cellFiles: files, reviews: [review('reasoning', 'pass'), review('fast', 'fail')], originals: {} });
    expect(JSON.stringify(files)).toBe(before);
  });
});

describe('a run that started under the current rules', () => {
  const brief = (mode: 'fast' | 'reasoning', ms: number): SavedCell => ({ cell: 'frozen-live-case', task: 'brief', mode, qualityRules: QUALITY_RULES_VERSION,
    summaryCell: { cell: 'frozen-live-case', task: 'brief', mode, order: 0, expected: 'artifact', requestOk: true, delivered: true, checks: { a: 'pass' }, requiredChecks: ['a'], quality: 'pass',
      totalMs: ms, providerMs: [ms], attempts: [], corrected: false, tokens: { input: 1, output: 1, reasoning: 0 }, unreceiptedAttempts: 0, estimatedTokens: 0 } });
  const briefReview = (mode: 'fast' | 'reasoning', failing: string[], kind: 'ai' | 'human-coach' = 'ai'): CellReview => ({ cell: 'frozen-live-case', task: 'brief', mode, reviewer: { kind, name: 't' }, reviewedAt: 'x', basis: ['t'],
    items: REQUIRED_REVIEW_ITEMS.brief.map(id => ({ id, status: failing.includes(id) ? 'fail' as const : 'pass' as const })) });
  const cellFiles = [brief('reasoning', 62_834), brief('fast', 10_211)];
  it('applies no retroactive rule, names the times from the data, and still refuses to call a failed fast review a speed-up', () => {
    const post = buildPostReview({ runId: 'b', cellFiles, rulesAsRun: QUALITY_RULES_VERSION, originals: {}, reviews: [briefReview('reasoning', []), briefReview('fast', ['factsAndEvidence', 'stallDisclosure'])] });
    expect(post.rules.retroactive).toBeNull();
    expect(post.retroactiveV2PlusReviews).toBeNull();
    expect(post.conclusion.verdictRetroactiveV2PlusReviews).toEqual([]);
    expect(post.asRunPlusReviews[0]).toMatchObject({ task: 'brief', verdict: 'review-failed', meetsTarget: false, validPairs: 0 });
    expect(post.asRunPlusReviews[0].autoComparable.reductionPct).toBe(83.7);
    expect(post.conclusion.statement).toContain('brief: reasoning 62.8 s, fast 10.2 s');
    expect(post.conclusion.statement).not.toMatch(/14\.9|63\.2/);                      // no text carried over from another run
    expect(post.conclusion.speedUpProven).toBe(false);
  });
  it('an AI pass of both cells stops at pending-coach-review; only coach reviews make the pair met', () => {
    expect(buildPostReview({ runId: 'b', cellFiles, rulesAsRun: QUALITY_RULES_VERSION, originals: {}, reviews: [briefReview('reasoning', []), briefReview('fast', [])] }).asRunPlusReviews[0])
      .toMatchObject({ verdict: 'pending-coach-review', meetsTarget: false });
    expect(buildPostReview({ runId: 'b', cellFiles, rulesAsRun: QUALITY_RULES_VERSION, originals: {}, reviews: [briefReview('reasoning', [], 'human-coach'), briefReview('fast', [], 'human-coach')] }).asRunPlusReviews[0])
      .toMatchObject({ verdict: 'met', meetsTarget: true });
  });
});

const dir = process.env.POST_REVIEW_DIR;
describe.skipIf(!dir)('write post-review.json for a run directory', () => {
  it('reads cells and reviews, records the hashes of the original evidence, and refuses to replace an existing conclusion', () => {
    const cellDir = path.join(dir!, 'cells');
    const names = fs.readdirSync(cellDir).filter(name => name.endsWith('.json')).sort();
    const originals: Record<string, string> = {};
    for (const name of ['manifest.json', 'ledger.json', 'summary.json']) originals[name] = sha(path.join(dir!, name));
    for (const name of names) originals[`cells/${name}`] = sha(path.join(cellDir, name));
    const cellFiles = names.map(name => JSON.parse(fs.readFileSync(path.join(cellDir, name), 'utf8')) as SavedCell);
    const reviews = JSON.parse(fs.readFileSync(path.join(dir!, 'reviews.json'), 'utf8')) as CellReview[];
    const manifest = JSON.parse(fs.readFileSync(path.join(dir!, 'manifest.json'), 'utf8'));
    const post = buildPostReview({ runId: manifest.runId, cellFiles, reviews, originals, rulesAsRun: manifest.qualityRules });
    fs.writeFileSync(path.join(dir!, 'post-review.json'), JSON.stringify(post, null, 1), { flag: 'wx' });
    for (const [name, hash] of Object.entries(originals)) expect(sha(path.join(dir!, name))).toBe(hash);
  });
});
