// Builds the after-review conclusion for a finished benchmark run WITHOUT touching the run's own files. Input: the saved cell files, the reviews written for
// them, and the SHA-256 of the original evidence (so the conclusion states which bytes it was drawn from). Output: one object, written once next to the run as
// `post-review.json` (qa/post-review.test.ts, on demand, exclusive create). The original summary stays what it was when the run ended: it did not know the
// reviews, and this file does not pretend that it did.
import { judgeQuality, summarize, type Cell, type CellReview } from './bench-lib';
import { judgeIntake, QUALITY_RULES_VERSION, SCENARIOS } from './bench-matrix';

export interface SavedCell { cell: string; task: string; mode: string; result?: Record<string, any>; summaryCell: Cell; qualityRules?: string }

const V1 = 'v1 (seven automatic checks)';

export function buildPostReview(input: { runId: string; cellFiles: SavedCell[]; reviews: CellReview[]; originals: Record<string, string>; rulesAsRun?: string }) {
  const rulesAsRun = input.rulesAsRun ?? V1;
  // A run started under the current rules needs no retroactive pass: its checks already are the current ones.
  const needsRetro = rulesAsRun !== QUALITY_RULES_VERSION;
  const asRun = input.cellFiles.map(file => file.summaryCell);
  // Retroactive: the rules written after the run, applied to the saved sessions. Only intake cells have a rule that changed.
  const retro = !needsRetro ? asRun : input.cellFiles.map(file => {
    if (file.task !== 'intake') return file.summaryCell;
    const scenario = SCENARIOS.find(item => item.id === file.cell);
    if (!scenario || !file.result) throw new Error(`No scenario or saved result for ${file.cell}.`);
    const judged = judgeIntake(scenario, file.result);
    return { ...file.summaryCell, checks: judged.checks, requiredChecks: judged.required, quality: judgeQuality(judged.checks, judged.required) };
  });
  const asRunWithReviews = summarize(asRun, { reviews: input.reviews });
  const retroactive = needsRetro ? summarize(retro, { reviews: input.reviews }) : null;
  const ms = (value: number | null) => value === null ? 'n/a' : `${(value / 1000).toFixed(1)} s`;
  const times = asRunWithReviews.map(row => `${row.task}: reasoning ${ms(row.autoComparable.medianMsReasoning)}, fast ${ms(row.autoComparable.medianMsFast)}`).join('; ');
  return {
    kind: 'POST-REVIEW CONCLUSION. Written after the run; the run\'s own files are unchanged and its summary.json still shows what the run knew when it ended.',
    runId: input.runId,
    originalEvidenceSha256: input.originals,
    rules: { asRun: rulesAsRun, retroactive: needsRetro ? QUALITY_RULES_VERSION : null,
      note: needsRetro ? 'The current rules were added after this run. They are applied here to the saved results only, and are frozen for runs that start after them.' : 'The run started under the current rules; no retroactive pass was needed.' },
    reviews: input.reviews.map(review => ({ key: `${review.cell}:${review.task}:${review.mode}`, reviewer: review.reviewer, reviewedAt: review.reviewedAt, basis: review.basis, items: review.items })),
    asRunPlusReviews: asRunWithReviews,
    retroactiveV2PlusReviews: retroactive,
    conclusion: {
      speedUpProven: false,
      statement: `Waiting time over the automatically valid pairs (descriptive): ${times}. `
        + (asRunWithReviews.some(row => row.meetsTarget) ? 'A pair passed automatic checks and review and met the target; this is still one pair and no default is changed.'
          : 'No pair is both reviewed-valid and at least 30% faster, so no speed-up is proven. One pair also cannot separate the mode from run-to-run variation, and no default is changed.'),
      verdictAsRunPlusReviews: asRunWithReviews.map(row => ({ task: row.task, verdict: row.verdict, meetsTarget: row.meetsTarget })),
      verdictRetroactiveV2PlusReviews: (retroactive ?? []).map(row => ({ task: row.task, verdict: row.verdict, meetsTarget: row.meetsTarget })),
      reviewerKinds: [...new Set(input.reviews.map(review => review.reviewer.kind))],
      humanCoachReview: input.reviews.some(review => review.reviewer.kind === 'human-coach') ? 'present' : 'not done: every review on file is by an AI',
      trainingUsability: 'not run: no practice was generated in this run',
    },
  };
}
