import type { TacticalPlan } from './contracts';

export function planFingerprint(plan: TacticalPlan): string {
  return JSON.stringify(plan.steps.map(step => [step.actorId, step.kind, step.target.x, step.target.y, step.targetId,
    step.start, step.end, step.after === null ? null : plan.steps.findIndex(item => item.id === step.after), step.condition, step.radius]));
}

/**
 * Who does what to whom, in dependency order. Timing windows, radii, shot/pass coordinates and hold positions are ignored; carry and move targets
 * are compared on a 3 m grid (cells, so two points just either side of a cell edge count as different). Two plans with the same structure are the same tactic with different numbers.
 */
export function planStructure(plan: TacticalPlan): string {
  const spatial = (step: TacticalPlan['steps'][number]) => step.kind === 'carry' || step.kind === 'move' ? [Math.round(step.target.x / 3), Math.round(step.target.y / 3)] : null;
  return JSON.stringify(plan.steps.map(step => [step.actorId, step.kind, step.targetId, step.after === null ? null : plan.steps.findIndex(item => item.id === step.after), step.condition, spatial(step)]));
}
