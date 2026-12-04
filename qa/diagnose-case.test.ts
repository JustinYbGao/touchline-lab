// Offline diagnosis of an exported case. Skipped unless CASE_FILE is set:
//   CASE_FILE=docs/evidence/kiro/<file>.json [PLAN=<planId>] npx vitest run qa/diagnose-case.test.ts
// Prints the scene, each plan's steps, per-opponent outcome counts and one fixed-input trace (reaction 0, pace 1, error 0, seed 5).
import fs from 'node:fs';
import { describe, it } from 'vitest';
import { analyzeSession, findPlanCounterexample } from '../src/ai/experiment';
import { simulatePlan } from '../src/ai/simulation';

const file = process.env.CASE_FILE;
describe.skipIf(!file)('diagnose exported case', () => {
  it('prints diagnostics', () => {
    const data = JSON.parse(fs.readFileSync(file!, 'utf8'));
    const revision = data.case.revisions.find((r: { id: string }) => r.id === data.case.activeRevisionId);
    const session = revision.session;
    const only = process.env.PLAN;
    const batch = analyzeSession(session);
    const out: string[] = [];
    const sc = session.scene;
    out.push(`SCENE focus=#${sc.focusId} ball=${JSON.stringify(sc.ball)}  home: ${sc.players.filter((p: any) => p.team === 'home').map((p: any) => `#${p.number}${p.role}(${p.x},${p.y})`).join(' ')}`);
    out.push(`        away: ${sc.players.filter((p: any) => p.team === 'away').map((p: any) => `#${p.number}${p.role}(${p.x},${p.y})`).join(' ')}`);
    out.push(`CONSTRAINTS ${JSON.stringify(revision.constraints.map((c: any) => `${c.kind}:${c.playerId ?? ''}${c.action ?? ''}`))}`);
    for (const o of session.opponents) out.push(`OPP ${o.id}: ${o.steps.map((s: any) => `#${s.actorId} ${s.kind}${s.targetId ?? ''}@${s.start}`).join(', ')}`);
    for (const r of batch.results) {
      if (only && r.plan.id !== only) continue;
      out.push(`\nPLAN ${r.plan.id} "${r.plan.title}" shots ${r.shots} turnovers ${r.turnovers} retained ${r.retained} stalled ${r.stalled} | ` + r.byOpponent.map(o => `${o.id}:${o.shots}s/${o.turnovers}t`).join(' '));
      const cond = { opponentId: session.opponents[0].id, reaction: 0, pace: 1, passError: 0, seed: 5 };
      const ro = simulatePlan(session, r.plan, cond, true);
      const ex = new Map(ro.execution.map(e => [e.stepId, e]));
      out.push(`  fixed input ${JSON.stringify(cond)} -> ${ro.outcome}, duration ${ro.duration}, utility ${ro.utility.toFixed(2)}`);
      for (const s of r.plan.steps) { const e = ex.get(s.id)!; out.push(`  ${s.id} #${s.actorId} ${s.kind} t${s.start}-${s.end} after=${s.after ?? '-'} to=${s.targetId ?? `${s.target.x},${s.target.y}`} guard=${s.condition}(${s.radius}) => ${e.status}/${e.blocker} ${e.startedAt ?? '-'}..${e.endedAt ?? '-'}`); }
      for (const e of ro.events.filter(e => !/ starts: /.test(e.message))) out.push(`    t=${e.time.toFixed(1)} ${e.type}: ${e.message}`);
      const ce = findPlanCounterexample(session, r.plan.id, batch);
      if (!ce.found) out.push(`  COUNTEREXAMPLE none within the bounded search (${ce.numRuns} generated inputs)`);
      else {
        out.push(`  COUNTEREXAMPLE ${JSON.stringify(ce.condition)} generated=${ce.numRuns} shrinks=${ce.numShrinks} comparator=${ce.alternativePlanId ?? 'baseline'} failure=${ce.failure!.outcome} u=${ce.failure!.utility.toFixed(2)} vs ${(ce.alternative ?? ce.baseline)!.utility.toFixed(2)}`);
        for (const e of ce.failure!.events.filter(e => !/ starts: /.test(e.message))) out.push(`    t=${e.time.toFixed(1)} ${e.type}: ${e.message}`);
      }
    }
    console.log(out.join('\n'));
  });
});
