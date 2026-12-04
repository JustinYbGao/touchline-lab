// Inspect the active revision of an exported case: program steps, fingerprints, constraint check, retest record.
//   CASE_FILE=docs/evidence/kiro/<file>.json npx vitest run qa/inspect-revision.test.ts
import fs from 'node:fs';
import { describe, it } from 'vitest';
import { planFingerprint } from '../src/ai/program';
import { analyzeSession } from '../src/ai/experiment';
import { planConstraintViolations } from '../src/coach/constraints';

const file = process.env.CASE_FILE;
describe.skipIf(!file)('inspect revision', () => {
  it('prints', () => {
    const data = JSON.parse(fs.readFileSync(file!, 'utf8'));
    const rev = data.case.revisions.find((r: any) => r.id === data.case.activeRevisionId);
    const session = rev.session; const batch = analyzeSession(session);
    const out: string[] = [`active revision kind=${rev.kind} label="${rev.label}" constraints=${JSON.stringify(rev.constraints.map((c: any) => `${c.kind}:#${c.playerId ?? ''} ${c.action ?? ''}`))}`];
    for (const r of batch.results) {
      out.push(`\nPLAN ${r.plan.id} "${r.plan.title}" shots ${r.shots} turn ${r.turnovers} retained ${r.retained} | fp ${planFingerprint(r.plan).slice(0, 12)} | rule violations: ${planConstraintViolations(session, r.plan, rev.constraints, batch.conditions).map(v => v.constraint).join('; ') || 'none'}`);
      for (const s of r.plan.steps) out.push(`   ${s.id} #${s.actorId} ${s.kind} t${s.start}-${s.end} after=${s.after ?? '-'} to=${s.targetId ?? `${s.target.x},${s.target.y}`} ${s.condition}(${s.radius})`);
    }
    out.push('\nRETEST ' + JSON.stringify(rev.retest));
    console.log(out.join('\n'));
  });
});
