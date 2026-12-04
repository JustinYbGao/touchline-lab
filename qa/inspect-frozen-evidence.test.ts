// On-demand review aid: prints the frozen live case's computed evidence (the same evidence the briefs were written from): per-plan pool numbers, the
// counterexamples, and for every evidence id the plan, kind, outcome and each step's status. Not part of `npm test`.
//   INSPECT_FROZEN=1 npx vitest run qa/inspect-frozen-evidence.test.ts
import { describe, it } from 'vitest';
import { frozenAnalysis } from './bench-matrix';

describe.skipIf(!process.env.INSPECT_FROZEN)('frozen evidence', () => {
  it('prints it', () => {
    const { analysis, revision } = frozenAnalysis();
    const home = (id: number) => { const p = revision.session.scene.players.find(q => q.id === id); return p ? `${p.team} #${p.number}` : String(id); };
    const lines: string[] = [];
    for (const r of analysis.batch.results) lines.push(`PLAN ${r.plan.id} "${r.plan.title}": samples ${r.samples} retained ${r.retained} stalled ${r.stalled} turnovers ${r.turnovers} shots ${r.shots} score ${r.score.toFixed(3)}`);
    for (const c of analysis.counters) lines.push(`COUNTER ${c.planId}: found ${c.found}, runs ${c.numRuns}, shrinks ${c.numShrinks}`);
    for (const e of analysis.evidence) {
      lines.push(`EVIDENCE ${e.id} plan ${e.planId} kind ${e.kind} outcome ${e.outcome} turnover ${e.turnover} time ${e.time}`);
      for (const x of e.execution) lines.push(`    ${x.stepId} ${home(x.actorId)} ${x.kind} ${x.status} blocker ${x.blocker}`);
    }
    process.stdout.write(lines.join('\n') + '\n');
  });
});
