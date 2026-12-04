import type { AiSession, SampleCondition, TacticalPlan } from '../ai/contracts.ts';
import { simulatePlan } from '../ai/simulation.ts';
import type { CoachConstraint } from './contracts.ts';

export interface ConstraintViolation { planId: string; constraint: string; condition: SampleCondition | null; time: number | null }

/**
 * Checks one home plan against typed coach constraints. Static constraints are checked on the program and
 * starting scene; stay-behind-ball is checked on complete simulated traces for every supplied condition.
 */
export function planConstraintViolations(session: AiSession, plan: TacticalPlan, constraints: CoachConstraint[], conditions: SampleCondition[]): ConstraintViolation[] {
  const violations: ConstraintViolation[] = [];
  for (const c of constraints) {
    const player = session.scene.players.find(p => p.id === c.playerId);
    if (c.kind === 'avoid-action' && plan.steps.some(s => s.actorId === c.playerId && s.kind === c.action)) violations.push({ planId: plan.id, constraint: c.text, condition: null, time: null });
    if (c.kind === 'fixed-start' && player && (player.x !== c.x || player.y !== c.y)) violations.push({ planId: plan.id, constraint: c.text, condition: null, time: 0 });
    if (c.kind === 'stay-behind-ball') {
      for (const condition of conditions) {
        const rollout = simulatePlan(session, plan, condition);
        const violation = rollout.frames.find(frame => {
          const actor = frame.players.find(p => p.id === c.playerId);
          return actor && actor.x > frame.ball.x + 0.25;
        });
        if (violation) { violations.push({ planId: plan.id, constraint: c.text, condition, time: violation.time }); break; }
      }
    }
  }
  return violations;
}
