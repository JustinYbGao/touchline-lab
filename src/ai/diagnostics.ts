import type { AiSession, ExecutionBlocker, Rollout, SampleCondition, StepExecution, TacticalPlan } from './contracts.ts';
import { simulatePlan } from './simulation.ts';

/**
 * Generation-time execution checks for newly authored home programs.
 *
 * These checks are NOT part of parsing or storage. Stored cases are never re-checked this way, so older cases keep importing and replaying
 * unchanged. They run only where a program enters the application from the model (create, program refresh or repair, revision).
 *
 * Two kinds of finding, kept apart on purpose:
 * - `impossible`: PROVEN from the program and the engine's own movement rules, whatever the opponents do. Only this can trigger the one
 *   bounded model correction. Today the single proven class is a move or carry whose time window cannot be met, with other steps depending on it.
 * - `risk`: observed, or proven but harmless, or only true if a cue fires. Shown as evidence, never a reason to reject: waiting, holding and
 *   passing into pressure can be the comparison a coach wants.
 *
 * The parked-defenders run below is an observation in a CHANGED scene, not a proof: moving the opponents changes proximity guards, passing
 * lanes and the offside line, so a step that fails there may complete in the coach's real scene.
 */
export interface ExecutionFinding {
  kind: 'impossible' | 'risk';
  code: 'window-too-short' | 'blocked-in-test-scene' | 'carrier-wait' | 'scheduled-wait';
  planId: string;
  stepId: string;
  /** Plain English, naming players by shirt number where possible, and naming the conditions the statement holds under. */
  message: string;
}

// Engine movement constants (src/ai/simulation.ts). A test pins them to the engine's real behaviour, so a drift in either fails loudly.
export const DT = 0.1;
export const ACCELERATION = 4.65;
export const ARRIVED = 0.19;
// The engine's speedLimit(): 6 m/s while carrying the ball, otherwise 7.2 m/s, or 5 m/s for a goalkeeper (away players are scaled by pace, which does not apply to home).
export const CARRY_SPEED = 6;
export const FIELD_SPEED = 7.2;
export const KEEPER_SPEED = 5;
const EPSILON = 1e-8;

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const timeTick = (seconds: number) => Math.ceil(seconds * 10 - EPSILON);

type Mover = { x: number; y: number; vx?: number; vy?: number; role: string };

/**
 * The highest speed the engine ever lets this player move at, over every state he can be in before reaching a target: with the ball, or without it.
 * An optimistic bound must use the maximum across states, because a player can change state on the way (receive, then carry). For a goalkeeper
 * that is 6 m/s (carrying; 5 m/s without the ball); for everyone else 7.2 m/s (without the ball; 6 m/s carrying).
 */
export const topSpeed = (role: string) => Math.max(CARRY_SPEED, role === 'GK' ? KEEPER_SPEED : FIELD_SPEED);

/**
 * A lower bound, in engine ticks, on the time any home player needs to come within the arrival radius of `target`.
 *
 * It is the best case the engine's motion model allows: a straight line, no braking, full acceleration from the initial speed (pointed at
 * the target) up to the fastest speed any player can reach. Opponents, guards, other steps and the ball cannot make a player faster, so no
 * execution can arrive sooner. It is measured from time zero, not from the step's start, because the player may already be running.
 */
export function fastestArrivalTicks(player: Mover, target: { x: number; y: number }): number {
  const top = topSpeed(player.role);
  const needed = distance(player, target) - ARRIVED;
  if (needed <= 0) return 0;
  let speed = Math.min(Math.hypot(player.vx ?? 0, player.vy ?? 0), top);
  let covered = 0;
  for (let tick = 1; tick <= 100000; tick++) {
    speed = Math.min(top, speed + ACCELERATION * DT);
    covered += speed * DT;
    if (covered >= needed) return tick;
  }
  return Infinity;
}

/** One tick of margin covers the engine's order of arrival check and step bookkeeping. */
const WINDOW_MARGIN_TICKS = 1;

/** How a throwaway test scene is described to the reader, in every message that depends on it. */
const TEST_SCENE = 'a test scene in which every opponent is moved to the far goal line and holds (proximity cues, passing lanes and the offside line therefore differ from yours)';
const PARK_X = 104.5;

function parkedSession(session: AiSession): { session: AiSession; condition: SampleCondition } {
  const away = session.scene.players.filter(player => player.team === 'away');
  const parked = new Map(away.map((player, index) => [player.id, { x: PARK_X, y: index < 6 ? 1 + index : 67 - (index - 6) }]));
  const players = session.scene.players.map(player => parked.has(player.id) ? { ...player, ...parked.get(player.id)!, vx: 0, vy: 0 } : player);
  const holder = away[0];
  const park: TacticalPlan = { id: 'parked-dry-run', title: 'Parked defenders', summary: 'Every defender holds on the goal line.',
    steps: [{ id: 'park', actorId: holder.id, kind: 'hold', target: parked.get(holder.id)!, targetId: null, start: 0, end: 10, after: null, condition: 'always', radius: 0 }] };
  return { session: { ...session, scene: { ...session.scene, players }, opponents: [park] },
    condition: { opponentId: park.id, reaction: 0, pace: 1, passError: 0, seed: 1 } };
}

/** An observation in the changed test scene described by TEST_SCENE. Never a proof about the coach's scene. The stored session is not modified. */
export function parkedDefendersRun(session: AiSession, plan: TacticalPlan): Rollout {
  const scene = parkedSession(session);
  return simulatePlan(scene.session, plan, scene.condition, false);
}

const label = (session: AiSession, id: number) => {
  const player = session.scene.players.find(item => item.id === id);
  return player ? `${player.team === 'home' ? 'home' : 'away'} #${player.number}` : `player ${id}`;
};

const stepText = (session: AiSession, step: TacticalPlan['steps'][number]) =>
  `Step "${step.id}" (${label(session, step.actorId)} ${step.kind}, window ${step.start}-${step.end} s)`;

const seconds = (ticks: number) => (ticks * DT).toFixed(1);

/**
 * Proven timing defects. A move or carry whose target cannot be reached by the end of its window under the engine's best-case movement
 * (see `fastestArrivalTicks`) can never complete, so nothing that depends on it can ever run.
 *
 * - `impossible`: the step has no cue (condition `always`) and at least one step depends on it.
 * - `risk` (still proven): the step is guarded by a cue, which may never fire, or nothing depends on it, so the player just stops when the
 *   window ends. Reported so the coach can see it; not grounds for a correction.
 */
export function contractFindings(session: AiSession, plan: TacticalPlan): ExecutionFinding[] {
  const dependents = new Map<string, string[]>();
  for (const step of plan.steps) if (step.after) dependents.set(step.after, [...(dependents.get(step.after) ?? []), step.id]);
  const findings: ExecutionFinding[] = [];
  for (const step of plan.steps) {
    if (step.kind !== 'move' && step.kind !== 'carry') continue;
    const actor = session.scene.players.find(player => player.id === step.actorId);
    if (!actor) continue;
    const fastest = fastestArrivalTicks(actor, step.target);
    if (!(fastest > timeTick(step.end) + WINDOW_MARGIN_TICKS)) continue;
    const waiting = dependents.get(step.id) ?? [];
    const proof = `${stepText(session, step)} cannot reach (${step.target.x}, ${step.target.y}) in time: it is ${distance(actor, step.target).toFixed(1)} m from ${label(session, step.actorId)}'s starting position, `
      + `and even at the engine's fastest movement (${topSpeed(actor.role)} m/s, ${ACCELERATION} m/s² acceleration, no braking) that takes at least ${seconds(fastest)} s, but the window closes at ${step.end} s. This holds whatever the opponents do.`;
    if (step.condition === 'always' && waiting.length) {
      findings.push({ kind: 'impossible', code: 'window-too-short', planId: plan.id, stepId: step.id,
        message: `${proof} The ${waiting.length} step(s) that depend on it (${waiting.map(id => `"${id}"`).join(', ')}) can therefore never run.` });
    } else {
      findings.push({ kind: 'risk', code: 'window-too-short', planId: plan.id, stepId: step.id,
        message: `${proof} ${step.condition !== 'always' ? 'It only runs if its cue fires, so this matters only then.' : 'Nothing depends on it, so the player simply stops when the window ends.'}` });
    }
  }
  return findings;
}

/** Blockers that mean "this branch was deliberately not taken" or "the play ended", not "something is wrong". */
const NOT_A_DEFECT = new Set<ExecutionBlocker>(['none', 'guard', 'branch-skipped', 'possession-gained', 'episode-ended']);

const BLOCKER_TEXT: Partial<Record<ExecutionBlocker, string>> = {
  dependency: 'waits for an earlier step that never completes',
  'no-ball': 'needs the ball, but the player does not have it at that time',
  'has-ball': 'is an off-ball run requested while the player holds the ball (use carry)',
  'actor-busy': 'is blocked because the same player is still busy with an earlier step',
  'time-window': 'never starts: its window closes before the steps it depends on finish',
  'target-not-reached': 'does not reach its target before its window closes',
  'pass-incomplete': 'sends the ball to a spot the receiver does not reach',
  'possession-lost': 'loses possession before it completes',
  offside: 'is released to a receiver who is offside in that scene',
};

/**
 * What did not complete in the changed test scene. Always a risk: the same step may complete in the coach's scene (a cue may fire, the
 * offside line differs). Only the first defective step of each dependency chain is reported; later steps fail as a consequence.
 * Steps already reported by `contractFindings` are skipped.
 */
export function observedFindings(session: AiSession, plan: TacticalPlan, rollout = parkedDefendersRun(session, plan), alreadyReported = new Set<string>()): ExecutionFinding[] {
  const byId = new Map(rollout.execution.map(item => [item.stepId, item]));
  const defective = (item?: StepExecution) => !!item && item.status !== 'completed' && item.status !== 'skipped' && !NOT_A_DEFECT.has(item.blocker);
  const findings: ExecutionFinding[] = [];
  for (const step of plan.steps) {
    const exec = byId.get(step.id);
    if (!exec || !defective(exec) || alreadyReported.has(step.id)) continue;
    if (step.after && defective(byId.get(step.after))) continue;
    const reason = BLOCKER_TEXT[exec.blocker] ?? `did not complete (${exec.blocker})`;
    findings.push({ kind: 'risk', code: 'blocked-in-test-scene', planId: plan.id, stepId: step.id,
      message: `In ${TEST_SCENE}: ${stepText(session, step)} ${reason}. That scene is not yours, so this may not happen in your situation; check the replay.` });
  }
  return findings;
}

/**
 * Tactical risk measured in the same test scene: the ball is held while the plan waits. Two shapes are reported: a hold with the ball that a
 * later step depends on, and a ball action scheduled later than the step it depends on completes. Neither is a defect (a deliberate wait can be
 * the comparison being made); both are exposed with their measured seconds and the scene they were measured in.
 */
export function waitingFindings(session: AiSession, plan: TacticalPlan, rollout = parkedDefendersRun(session, plan), minimumWait = 1): ExecutionFinding[] {
  const byId = new Map(rollout.execution.map(item => [item.stepId, item]));
  const hasDependent = new Set(plan.steps.flatMap(step => step.after ? [step.after] : []));
  const findings: ExecutionFinding[] = [];
  for (const step of plan.steps) {
    const exec = byId.get(step.id);
    if (!exec) continue;
    if (step.kind === 'hold' && exec.possessionHold && exec.startedAt !== null && exec.endedAt !== null && hasDependent.has(step.id) && exec.endedAt - exec.startedAt >= minimumWait) {
      findings.push({ kind: 'risk', code: 'carrier-wait', planId: plan.id, stepId: step.id,
        message: `In ${TEST_SCENE}: ${stepText(session, step)}: ${label(session, step.actorId)} holds the ball for ${(exec.endedAt - exec.startedAt).toFixed(1)} s (${exec.startedAt.toFixed(1)} to ${exec.endedAt.toFixed(1)} s) before the next step can start.` });
    }
    const parent = step.after ? byId.get(step.after) : undefined;
    if (parent?.status === 'completed' && parent.endedAt !== null && exec.startedAt !== null && (step.kind === 'pass' || step.kind === 'carry' || step.kind === 'shoot')) {
      const wait = exec.startedAt - parent.endedAt;
      if (wait >= minimumWait) {
        findings.push({ kind: 'risk', code: 'scheduled-wait', planId: plan.id, stepId: step.id,
          message: `In ${TEST_SCENE}: ${stepText(session, step)} is scheduled ${wait.toFixed(1)} s after the step it depends on completes (${parent.endedAt.toFixed(1)} s to ${exec.startedAt.toFixed(1)} s); the ball is held that long first.` });
      }
    }
  }
  return findings;
}

/** Everything the test bench shows for one stored program: proven timing defects first, then observations from the test scene. */
export function executionFindings(session: AiSession, plan: TacticalPlan): ExecutionFinding[] {
  const proven = contractFindings(session, plan);
  const rollout = parkedDefendersRun(session, plan);
  return [...proven, ...observedFindings(session, plan, rollout, new Set(proven.map(finding => finding.stepId))), ...waitingFindings(session, plan, rollout)];
}

/**
 * Generation-time boundary. Throws, with a message written for the model, only when a newly authored program has a PROVEN timing defect.
 * The caller turns the message into the one bounded correction request. Observations and risks never throw. Not used on import or storage.
 */
/** A proven timing defect in a newly authored program. `locations` lets a log name the program and step without copying model text. */
export class ExecutionError extends Error {
  constructor(message: string, readonly locations: { planId: string; stepId: string }[]) { super(message); }
}

export function assertExecutable(session: AiSession, plans: TacticalPlan[]) {
  const impossible = plans.flatMap(plan => contractFindings(session, plan)).filter(finding => finding.kind === 'impossible');
  if (!impossible.length) return;
  throw new ExecutionError(`A program cannot execute as written. ${impossible.map(finding => finding.message).join(' ')} `
    + 'Fix the timing: lengthen the window, start the run earlier, or choose a nearer target. '
    + 'Do not change player positions or opponent programs, and keep deliberate holds and guarded branches.',
    impossible.map(finding => ({ planId: finding.planId, stepId: finding.stepId })));
}
