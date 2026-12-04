// On-demand review aid for a saved benchmark cell. Prints, for each home plan, the nominal rollout and every step's status and blocker, and for each
// opponent step the shirt number behind its actor id, so a person can compare the program with the prose that describes it. Not part of `npm test`.
//   CELL_FILE=docs/evidence/kiro/bench/<run>/cells/<cell>.json npx vitest run qa/inspect-bench-cell.test.ts
import fs from 'node:fs';
import { describe, it } from 'vitest';
import { simulatePlan } from '../src/ai/simulation';
import { analyzeSession } from '../src/ai/experiment';

const file = process.env.CELL_FILE;
describe.skipIf(!file)('inspect a saved benchmark cell', () => {
  it('prints plans, opponents and the nominal rollouts', () => {
    const cell = JSON.parse(fs.readFileSync(file!, 'utf8'));
    const session = cell.result.session;
    const who = (id: number) => { const p = session.scene.players.find((q: { id: number }) => q.id === id); return p ? `${p.team} #${p.number} ${p.role} at (${p.x},${p.y})` : `unknown id ${id}`; };
    const lines: string[] = [];
    for (const opp of session.opponents) {
      lines.push(`OPPONENT ${opp.id}: ${opp.summary}`);
      for (const step of opp.steps) lines.push(`   ${step.id} actor ${step.actorId} = ${who(step.actorId)} ${step.kind} -> (${step.target.x},${step.target.y})${step.targetId ? ` target ${who(step.targetId)}` : ''} ${step.start}-${step.end}s ${step.condition}`);
    }
    const batch = analyzeSession(session);
    for (const plan of session.plans) {
      const condition = { opponentId: session.opponents[0].id, reaction: 0.3, pace: 1, passError: 0, seed: 5 };
      const rollout = simulatePlan(session, plan, condition);
      lines.push(`PLAN ${plan.id} vs ${condition.opponentId}: outcome ${rollout.outcome}, turnover ${rollout.turnover}, duration ${rollout.duration}`);
      for (const e of rollout.execution) lines.push(`   ${e.stepId} ${e.kind} ${e.status} blocker ${e.blocker} ${e.startedAt ?? '-'}..${e.endedAt ?? '-'}`);
      const r = batch.results.find(x => x.plan.id === plan.id)!;
      lines.push(`   shared pool: samples ${r.samples}, retained ${r.retained}, stalled ${r.stalled}, turnovers ${r.turnovers}, shots ${r.shots}; by opponent ${JSON.stringify(r.byOpponent)}`);
    }
    process.stdout.write(lines.join('\n') + '\n');
  });
});
