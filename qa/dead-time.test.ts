// Scheduled dead time = step.start minus the completion time of its `after` dependency (fixed nominal input), only where the dependency completed.
//   CASE_FILES=a.json,b.json npx vitest run qa/dead-time.test.ts      (also accepts public/data/ai-example.json)
import fs from 'node:fs';
import { describe, it } from 'vitest';
import { simulatePlan } from '../src/ai/simulation';

const files = (process.env.CASE_FILES ?? '').split(',').filter(Boolean);
describe.skipIf(!files.length)('dead time between dependency completion and start', () => {
  it('reports gaps', () => {
    const lines: string[] = [];
    for (const file of files) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const sessions: [string, any][] = data.case
        ? [[`${file} (active revision)`, data.case.revisions.find((r: any) => r.id === data.case.activeRevisionId).session]]
        : [[file, data.session]];
      for (const [label, session] of sessions) {
        const cond = { opponentId: session.opponents[0].id, reaction: 0, pace: 1, passError: 0, seed: 5 };
        lines.push(label);
        for (const plan of session.plans) {
          const ro = simulatePlan(session, plan, cond, false);
          const ex = new Map(ro.execution.map(e => [e.stepId, e]));
          const gaps: string[] = [];
          for (const s of plan.steps) {
            const e = ex.get(s.id)!; const dep = s.after ? ex.get(s.after) : undefined;
            if (dep?.endedAt != null && dep.status === 'completed') { const gap = s.start - dep.endedAt; if (gap > 0.5) gaps.push(`${s.id} waits ${gap.toFixed(1)}s (dependency done ${dep.endedAt.toFixed(1)}s, start ${s.start}s)`); }
          }
          lines.push(`  ${plan.id}: ${gaps.length ? gaps.join(', ') : 'no gap > 0.5 s'}  [${ro.outcome} at ${ro.duration}s]`);
        }
      }
    }
    console.log(lines.join('\n'));
  });
});
