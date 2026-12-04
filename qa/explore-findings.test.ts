// On-demand exploration: run the generation-time findings over every saved session. EXPLORE=1 npx vitest run qa/explore-findings.test.ts
import fs from 'node:fs';
import { describe, it } from 'vitest';
import { executionFindings, parkedDefendersRun } from '../src/ai/diagnostics';

const files = ['public/data/player-development-example.json', 'public/data/ai-example.json', ...fs.readdirSync('docs/evidence/kiro').filter(f => f.endsWith('.json')).map(f => `docs/evidence/kiro/${f}`)];
describe.skipIf(!process.env.EXPLORE)('explore', () => {
  it('prints', () => {
    const out: string[] = [];
    for (const file of files) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const sessions: [string, any][] = data.case ? data.case.revisions.filter((r: any, i: number, all: any[]) => r.id === data.case.activeRevisionId || i === 0).map((r: any) => [`${file.split('/').pop()} rev ${r.id.slice(0, 6)}`, r.session]) : [[file, data.session]];
      for (const [label, session] of sessions) {
        out.push(label);
        for (const plan of session.plans) {
          const findings = executionFindings(session, plan);
          const ro = parkedDefendersRun(session, plan);
          out.push(`  ${plan.id}: parked ${ro.outcome} @${ro.duration}s | ${findings.length ? findings.map(f => `[${f.kind}] ${f.message}`).join(' || ') : 'no findings'}`);
        }
      }
    }
    console.log(out.join('\n'));
  });
});
