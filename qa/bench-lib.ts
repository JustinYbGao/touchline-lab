// Pure helpers for the latency comparison (qa/latency-bench.test.ts). No network, no model.
//
// A speed result counts only for a PAIR in which both modes (1) got an answer, (2) of the kind the fixed input expects, (3) that passed every required
// automatic check, and (4) that passed every required REVIEW item. A review that is missing, pending or only partly done is not a pass, and a review
// that failed removes the cell from the comparison. The reviewer's identity is kept: an AI review never counts as a coach review. Time of cells that
// are not valid is reported next to the comparable time and never replaces it.
export type BenchMode = 'reasoning' | 'fast';
export type Expected = 'session' | 'clarification' | 'artifact';
/** pass/fail from a computed check; n/a does not apply to this input; unchecked means it was required and not computed. Unchecked is never a pass. */
export type Check = 'pass' | 'fail' | 'n/a' | 'unchecked';
export type Quality = 'pass' | 'fail' | 'unchecked';

export interface Cell {
  cell: string;                       // fixed input id
  task: string;
  mode: BenchMode;
  order: number;                      // position within its pair
  expected: Expected;                 // what this input is supposed to produce
  requestOk: boolean;                 // HTTP 200
  delivered: boolean;                 // the expected kind of result came back (a session for 'session', a clarification only for 'clarification')
  checks: Record<string, Check>;
  requiredChecks: string[];
  quality: Quality;
  totalMs: number;                    // every attempt of this task, corrections included
  providerMs: number[];
  attempts: { mode: BenchMode; finishReason?: string; correction?: string; outputTokens?: number; reasoningTokens?: number; inputTokens?: number }[];
  corrected: boolean;
  tokens: { input: number; output: number; reasoning: number };     // from receipts only
  unreceiptedAttempts: number;        // attempts with no usable receipt: their cost is UNKNOWN, see estimatedTokens
  estimatedTokens: number;            // conservative upper bound charged for those attempts
}

export const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Combines the computed checks of one cell. A required check that is absent or unchecked keeps the cell from passing. */
export function judgeQuality(checks: Record<string, Check>, required: string[]): Quality {
  const states = [...required.map(name => checks[name] ?? 'unchecked'), ...Object.values(checks)];
  if (states.includes('fail')) return 'fail';
  if (required.some(name => (checks[name] ?? 'unchecked') === 'unchecked' || checks[name] === 'n/a')) return 'unchecked';
  return 'pass';
}

/** True only for the kind of result the input was designed to produce. A clarification where a session is expected is not delivery. */
export const deliveredKind = (expected: Expected, requestOk: boolean, result: 'session' | 'clarification' | 'artifact' | 'none'): boolean =>
  requestOk && (expected === 'artifact' ? result === 'artifact' : result === expected);

// ---- reviews -------------------------------------------------------------------------------------------------------------------------------------

export type ReviewStatus = 'pass' | 'fail' | 'pending' | 'not-run';
export type ReviewerKind = 'ai' | 'human-coach';
export interface ReviewItem { id: string; status: ReviewStatus; note?: string }
/** One review of one cell. `basis` lists the evidence files read. `not-run` means the thing to review was never produced (for example no practice was generated). */
export interface CellReview {
  cell: string; task: string; mode: BenchMode;
  reviewer: { kind: ReviewerKind; name: string };
  reviewedAt: string;
  basis: string[];
  items: ReviewItem[];
}
/** What a reviewer must have passed, per task, before the cell may count. Other items may be recorded; a failed one still fails the review. */
export const REQUIRED_REVIEW_ITEMS: Record<string, string[]> = {
  intake: ['tacticalPlausibility', 'planTextMatchesExecution', 'opponentBehaviour', 'stallDisclosure'],
  brief: ['factsAndEvidence', 'insufficientEvidenceWording', 'stallDisclosure', 'adviceMatchesExecutionTrace'],
  training: ['practiceUsability', 'resourcesAndOrganisation', 'variationsUseRealEvidence'],
};
export const reviewKey = (c: { cell: string; task: string; mode: string }) => `${c.cell}:${c.task}:${c.mode}`;

export interface ReviewVerdict { status: 'pass' | 'fail' | 'pending'; byHuman: boolean; reasons: string[] }
/** fail: any recorded item failed. pass: every required item passed. Anything else (no review, pending, not-run, missing item) is pending, never a pass. */
export function judgeReview(review: CellReview | undefined, task: string): ReviewVerdict {
  const required = REQUIRED_REVIEW_ITEMS[task];
  if (!required) throw new Error(`No required review items are defined for task "${task}".`);
  if (!review) return { status: 'pending', byHuman: false, reasons: ['no review recorded'] };
  const ids = review.items.map(item => item.id);
  if (new Set(ids).size !== ids.length) throw new Error(`Review of ${reviewKey(review)} lists an item twice.`);
  const byHuman = review.reviewer.kind === 'human-coach';
  const failed = review.items.filter(item => item.status === 'fail');
  if (failed.length) return { status: 'fail', byHuman, reasons: failed.map(item => `${item.id}: failed`) };
  const open = required.filter(id => review.items.find(item => item.id === id)?.status !== 'pass');
  if (open.length) return { status: 'pending', byHuman, reasons: open.map(id => `${id}: ${review.items.find(item => item.id === id)?.status ?? 'missing'}`) };
  return { status: 'pass', byHuman, reasons: [] };
}

// ---- summary -------------------------------------------------------------------------------------------------------------------------------------

/** Below this many valid pairs no tail percentile is reported at all. */
export const MIN_PAIRS_FOR_TAIL = 20;
export const TARGET_REDUCTION_PCT = 30;

export interface ModeSummary {
  cells: number; delivered: number; qualityPass: number; qualityFail: number; qualityUnchecked: number; notDelivered: number; corrected: number;
  medianTotalMsAllAttempts: number | null;          // every cell, including failures: a cost figure, not "time to a valid result"
  tokensFromReceipts: { input: number; output: number; reasoning: number };
  reasoningShareOfReceiptedOutput: number | null;
  unreceiptedAttempts: number; estimatedTokensForUnreceipted: number;
}
const summarizeMode = (cells: Cell[]): ModeSummary => {
  const tokens = cells.reduce((sum, c) => ({ input: sum.input + c.tokens.input, output: sum.output + c.tokens.output, reasoning: sum.reasoning + c.tokens.reasoning }), { input: 0, output: 0, reasoning: 0 });
  return { cells: cells.length, delivered: cells.filter(c => c.delivered).length,
    qualityPass: cells.filter(c => c.delivered && c.quality === 'pass').length, qualityFail: cells.filter(c => c.delivered && c.quality === 'fail').length,
    qualityUnchecked: cells.filter(c => c.delivered && c.quality === 'unchecked').length, notDelivered: cells.filter(c => !c.delivered).length,
    corrected: cells.filter(c => c.corrected).length, medianTotalMsAllAttempts: median(cells.map(c => c.totalMs)),
    tokensFromReceipts: tokens, reasoningShareOfReceiptedOutput: tokens.output ? Math.round(tokens.reasoning / tokens.output * 1000) / 1000 : null,
    unreceiptedAttempts: cells.reduce((s, c) => s + c.unreceiptedAttempts, 0), estimatedTokensForUnreceipted: cells.reduce((s, c) => s + c.estimatedTokens, 0) };
};

export type Verdict = 'cannot-judge' | 'review-failed' | 'not-met' | 'pending-manual-review' | 'pending-coach-review' | 'met';
const autoValid = (c: Cell) => c.delivered && c.quality === 'pass';
const pct = (reasoning: number | null, fast: number | null) => reasoning && fast !== null ? Math.round((1 - fast / reasoning) * 1000) / 10 : null;

/**
 * Per task. Pairs use the same fixed input in both modes.
 *   auto-valid pair      both cells delivered the expected result and passed every required automatic check
 *   reviewed-valid pair  an auto-valid pair whose two cells also passed their review
 * `autoComparable` (descriptive only) is computed over auto-valid pairs. `comparable`, the figure a decision may use, only over reviewed-valid pairs.
 * Verdict, in this order: no auto-valid pair -> cannot-judge. Every auto-valid pair has a failed review -> review-failed. Any auto-valid pair with a review
 * still pending (or no review) -> pending-manual-review. Under the target, or fast not valid in more pairs than reasoning -> not-met. All passed reviews
 * by AI only -> pending-coach-review. Passed by a coach -> met. `meetsTarget` is true only for `met`. Never a distribution claim.
 */
export function summarize(cells: Cell[], options: { reviews?: CellReview[] } = {}) {
  const reviews = new Map<string, CellReview>();
  for (const review of options.reviews ?? []) {
    const key = reviewKey(review);
    if (reviews.has(key)) throw new Error(`Two reviews were given for ${key}.`);
    reviews.set(key, review);
  }
  return [...new Set(cells.map(c => c.task))].map(task => {
    const own = cells.filter(c => c.task === task);
    const ids = [...new Set(own.map(c => c.cell))].filter(id => ['reasoning', 'fast'].every(mode => own.some(c => c.cell === id && c.mode === mode)));
    const reviewOf = (cell: Cell) => judgeReview(reviews.get(reviewKey(cell)), task);
    const pairs = ids.map(id => {
      const reasoning = own.find(c => c.cell === id && c.mode === 'reasoning')!; const fast = own.find(c => c.cell === id && c.mode === 'fast')!;
      const reviewVerdict = { reasoning: reviewOf(reasoning), fast: reviewOf(fast) };
      const auto = autoValid(reasoning) && autoValid(fast);
      const state = !auto ? 'auto-invalid' as const
        : reviewVerdict.reasoning.status === 'fail' || reviewVerdict.fast.status === 'fail' ? 'review-failed' as const
        : reviewVerdict.reasoning.status === 'pending' || reviewVerdict.fast.status === 'pending' ? 'review-pending' as const : 'reviewed-valid' as const;
      return { id, reasoning, fast, reviewVerdict, state };
    });
    const autoPairs = pairs.filter(p => p.state !== 'auto-invalid');
    const reviewed = pairs.filter(p => p.state === 'reviewed-valid');
    const reasoning = summarizeMode(pairs.map(p => p.reasoning));
    const fast = summarizeMode(pairs.map(p => p.fast));
    // A cell is "valid" only if its pair is reviewed-valid; every other pair counts against the mode(s) that did not pass.
    const notValid = (mode: BenchMode) => pairs.filter(p => !(autoValid(p[mode]) && p.reviewVerdict[mode].status === 'pass')).length;
    const autoMs = { reasoning: median(autoPairs.map(p => p.reasoning.totalMs)), fast: median(autoPairs.map(p => p.fast.totalMs)) };
    const ms = { reasoning: median(reviewed.map(p => p.reasoning.totalMs)), fast: median(reviewed.map(p => p.fast.totalMs)) };
    const reductionPct = pct(ms.reasoning, ms.fast);
    const byHuman = reviewed.length > 0 && reviewed.every(p => p.reviewVerdict.reasoning.byHuman && p.reviewVerdict.fast.byHuman);
    let verdict: Verdict;
    if (!autoPairs.length) verdict = 'cannot-judge';
    else if (autoPairs.some(p => p.state === 'review-pending')) verdict = 'pending-manual-review';
    else if (!reviewed.length) verdict = 'review-failed';
    else if (reductionPct === null || reductionPct < TARGET_REDUCTION_PCT || notValid('fast') > notValid('reasoning')) verdict = 'not-met';
    else verdict = byHuman ? 'met' : 'pending-coach-review';
    return { task, pairs: pairs.length, validPairs: reviewed.length, autoValidPairs: autoPairs.length,
      autoComparable: { basis: 'DESCRIPTIVE ONLY: pairs where both modes delivered the expected result and passed every required automatic check, whatever the reviews say',
        medianMsReasoning: autoMs.reasoning, medianMsFast: autoMs.fast, reductionPct: pct(autoMs.reasoning, autoMs.fast) },
      comparable: { basis: 'pairs that passed the automatic checks AND whose two cells passed their review', medianMsReasoning: ms.reasoning, medianMsFast: ms.fast, reductionPct },
      notComparable: { reasoningPairsNotValid: notValid('reasoning'), fastPairsNotValid: notValid('fast'), share: pairs.length ? { reasoning: notValid('reasoning') / pairs.length, fast: notValid('fast') / pairs.length } : null },
      pairStates: pairs.map(p => ({ cell: p.id, state: p.state, reasoningReview: p.reviewVerdict.reasoning.status, fastReview: p.reviewVerdict.fast.status })),
      reviews: pairs.flatMap(p => (['reasoning', 'fast'] as const).map(mode => ({ key: reviewKey(p[mode]), status: p.reviewVerdict[mode].status,
        reviewer: reviews.get(reviewKey(p[mode]))?.reviewer ?? null, reasons: p.reviewVerdict[mode].reasons }))),
      reasoning, fast, verdict, meetsTarget: verdict === 'met',
      tail: reviewed.length >= MIN_PAIRS_FOR_TAIL ? 'enough valid pairs for a tail estimate' : `not reported: ${reviewed.length} valid pair(s), fewer than ${MIN_PAIRS_FOR_TAIL}`,
      humanCoachReview: byHuman ? 'done' : 'not done: the reviews that exist, if any, are by an AI or pending' };
  });
}

/** Alternates which mode goes first in each pair so a drifting provider does not favour one mode. */
export const pairOrder = (pairIndex: number): BenchMode[] => pairIndex % 2 === 0 ? ['fast', 'reasoning'] : ['reasoning', 'fast'];
