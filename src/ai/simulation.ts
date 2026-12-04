import type { Frame, Player, Point, SimEvent } from '../domain';
import type { AiSession, ExecutionBlocker, Rollout, SampleCondition, Step, StepExecution, TacticalPlan } from './contracts';
import { GOAL_HALF, GOAL_Y, LENGTH, MAX_SECONDS, WIDTH } from './schema.ts';

const DT = 0.1;
const ACCELERATION = 4.65;
const PASS_SPEED = 22;
const SHOT_SPEED = 27;
const ARRIVED = 0.19;
const RECEIVE_RADIUS = 1.05;
// A marking reference, not a body-collision solver or calibrated match distance.
const MARKING_DISTANCE = 1.2;
const EPSILON = 1e-8;
const MAX_TICKS = MAX_SECONDS * 10;

type Body = Player & { vx: number; vy: number };
type Phase = {
  step: Step; actor: Body; start: number; end: number; dependency?: Phase;
  status: 'pending' | 'active' | 'flight' | 'complete' | 'expired';
  startedAt: number | null; endedAt: number | null; blocker: ExecutionBlocker; guardMatched?: boolean;
  holdStartedWithBall?: boolean;
};
type Flight = { aim: Point; phase: Phase; receiver: Body | null };

const coords = ({ x, y }: Point): Point => ({ x, y });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));
const onPitch = ({ x, y }: Point): Point => ({ x: clamp(x, 0, LENGTH), y: clamp(y, 0, WIDTH) });
const lerp = (a: Point, b: Point, fraction: number): Point =>
  ({ x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction });
const timeTick = (seconds: number) => Math.ceil(seconds * 10 - EPSILON);

function segmentDistance(a: Point, b: Point, point: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const f = lengthSquared ? clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared) : 0;
  return distance(point, lerp(a, b, f));
}

function firstPitchExit(a: Point, b: Point) {
  let t = Infinity;
  if (b.x < 0) t = Math.min(t, -a.x / (b.x - a.x));
  if (b.x > LENGTH) t = Math.min(t, (LENGTH - a.x) / (b.x - a.x));
  if (b.y < 0) t = Math.min(t, -a.y / (b.y - a.y));
  if (b.y > WIDTH) t = Math.min(t, (WIDTH - a.y) / (b.y - a.y));
  return t;
}

// Earliest entry into the player's contact radius. Both paths are linear
// interpolations over the same interval, so sweep their relative motion.
function firstTouch(ball0: Point, ball1: Point, player0: Point, player1: Point, radius: number) {
  const x = ball0.x - player0.x;
  const y = ball0.y - player0.y;
  const dx = ball1.x - player1.x - x;
  const dy = ball1.y - player1.y - y;
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  const b = x * dx + y * dy;
  const discriminant = b * b - a * c;
  if (a <= EPSILON || b >= 0 || discriminant < 0) return Infinity;
  const t = (-b - Math.sqrt(discriminant)) / a;
  return t >= 0 && t <= 1 ? t : Infinity;
}

function advance(player: Body, target: Point, speed: number) {
  const gap = distance(player, target);
  const wanted = Math.min(speed, Math.sqrt(2 * ACCELERATION * gap));
  const vx = gap > EPSILON ? (target.x - player.x) / gap * wanted : 0;
  const vy = gap > EPSILON ? (target.y - player.y) / gap * wanted : 0;
  const dv = Math.hypot(vx - player.vx, vy - player.vy);
  const scale = dv > 0 ? Math.min(1, ACCELERATION * DT / dv) : 1;
  player.vx += (vx - player.vx) * scale;
  player.vy += (vy - player.vy) * scale;
  const next = onPitch({ x: player.x + player.vx * DT, y: player.y + player.vy * DT });
  player.vx = (next.x - player.x) / DT;
  player.vy = (next.y - player.y) / DT;
  Object.assign(player, next);
}

function utilityFor(session: AiSession, result: Pick<Rollout, 'outcome' | 'turnover' | 'retained' | 'quality' | 'progress'>) {
  if (result.turnover) return 0;
  if (session.objective === 'retain') {
    if (result.retained) return (result.outcome === 'retained' ? 0.68 : 0.35) + 0.32 * result.progress;
    return result.outcome === 'shot' ? 0.10 + 0.30 * result.quality : 0;
  }
  if (result.outcome === 'shot') return 0.18 + 0.82 * result.quality;
  if (!result.retained) return 0;
  return (result.outcome === 'retained' ? 0.15 : 0.07) + 0.30 * result.progress;
}

function speedLimit(player: Body, carrying: boolean, pace: number) {
  return (carrying ? 6 : player.role === 'GK' ? 5 : 7.2) * (player.team === 'away' ? pace : 1);
}

export function simulatePlan(session: AiSession, plan: TacticalPlan, condition: SampleCondition, capture = true): Rollout {
  const opponent = session.opponents.find(p => p.id === condition.opponentId);
  if (!opponent) throw new Error(`Unknown opponent program: ${condition.opponentId}`);
  if (!Number.isSafeInteger(condition.seed) || !Number.isFinite(condition.reaction) || condition.reaction < 0 || condition.reaction > 0.8
      || !Number.isFinite(condition.pace) || condition.pace < 0.85 || condition.pace > 1.1
      || !Number.isFinite(condition.passError) || Math.abs(condition.passError) > 1) {
    throw new Error('Invalid sample condition: check reaction, pace, passError and seed');
  }
  const bodies = session.scene.players.map<Body>(p => ({ ...p, vx: p.vx ?? 0, vy: p.vy ?? 0 }));
  const byId = new Map(bodies.map(p => [p.id, p]));
  const home = bodies.filter(p => p.team === 'home');
  const away = bodies.filter(p => p.team === 'away');
  let ball = coords(session.scene.ball);
  let owner = byId.get(session.scene.focusId);
  if (!owner || owner.team !== 'home') throw new Error('Expected an initial home ball owner');
  for (const player of bodies) {
    const speed = Math.hypot(player.vx, player.vy);
    const scale = speed ? Math.min(1, speedLimit(player, owner === player, condition.pace) / speed) : 1;
    player.vx *= scale;
    player.vy *= scale;
  }
  const initialX = ball.x;
  let flight: Flight | undefined;
  let outcome: Rollout['outcome'] | undefined;
  let quality = 0;
  let progress = 0;
  let turnover = false;
  let duration = 0;
  const frames: Frame[] = [];
  const events: SimEvent[] = [];

  function compile(program: TacticalPlan, delay: number): Phase[] {
    const phases = program.steps.map<Phase>(step => {
      const actor = byId.get(step.actorId);
      if (!actor) throw new Error(`Unknown actor: ${step.actorId}`);
      return { step, actor, start: timeTick(step.start + delay), end: timeTick(step.end + delay), status: 'pending', startedAt: null, endedAt: null, blocker: 'none' };
    });
    const phasesById = new Map(phases.map(phase => [phase.step.id, phase]));
    for (const phase of phases) if (phase.step.after !== null) {
      phase.dependency = phasesById.get(phase.step.after);
      if (!phase.dependency) throw new Error(`Unknown predecessor: ${phase.step.after}`);
    }
    return phases;
  }
  const homePhases = compile(plan, 0);
  const phases = [...homePhases, ...compile(opponent, condition.reaction)];
  const horizon = Math.min(MAX_TICKS, Math.max(...phases.map(phase => phase.end)));
  const reactionTick = timeTick(condition.reaction);
  const recordProgress = (x: number) => { progress = Math.max(progress, clamp((x - initialX) / Math.max(1, LENGTH - initialX))); };

  function frame(time: number) {
    if (!capture) return;
    const value = { time, players: bodies.map(p => ({ ...p })), ball: coords(ball), ownerId: owner?.id ?? null };
    if (frames.at(-1)?.time === time) frames[frames.length - 1] = value;
    else frames.push(value);
  }

  function event(time: number, type: string, message: string, player?: Body) {
    if (capture) events.push({ time: Number(time.toFixed(3)), type, message, ...(player ? { playerId: player.id } : {}) });
  }

  function lose(kind: 'intercepted' | 'out' | 'incomplete', point: Point, newOwner?: Body) {
    outcome = kind;
    ball = onPitch(point);
    owner = newOwner;
    flight = undefined;
    turnover = true;
  }

  function destination(phase: Phase): Point {
    switch (phase.step.kind) {
      case 'press': return ball;
      case 'mark': {
        const player = byId.get(phase.step.targetId!);
        if (!player) throw new Error(`Unknown mark target: ${phase.step.targetId}`);
        const gap = distance(phase.actor, player);
        const direction = gap > EPSILON
          ? { x: (phase.actor.x - player.x) / gap, y: (phase.actor.y - player.y) / gap }
          : { x: player.x < LENGTH / 2 ? 1 : -1, y: 0 };
        return onPitch({ x: player.x + direction.x * MARKING_DISTANCE, y: player.y + direction.y * MARKING_DISTANCE });
      }
      case 'hold': return phase.actor;
      default: return phase.step.target;
    }
  }

  function guardSatisfied(phase: Phase) {
    const { step, actor } = phase;
    const defenders = actor.team === 'home' ? away : home;
    if (step.condition === 'opponent_near' || step.condition === 'opponent_far') {
      const nearby = defenders.some(p => distance(p, actor) <= step.radius);
      return step.condition === 'opponent_near' ? nearby : !nearby;
    }
    const target = destination(phase);
    const closed = defenders.some(p => segmentDistance(actor, target, p) <= step.radius);
    return step.condition === 'lane_blocked' ? closed : !closed;
  }

  function startBlocker(phase: Phase, command: Phase | undefined, time: number): ExecutionBlocker {
    const { step, actor, dependency } = phase;
    if (dependency && dependency.status !== 'complete') return 'dependency';
    if ((step.kind === 'pass' || step.kind === 'shoot' || step.kind === 'carry') && actor !== owner) return 'no-ball';
    if (step.kind === 'move' && actor === owner) return 'has-ball';
    if (command && command.startedAt !== time) return 'actor-busy';
    if (step.condition !== 'always') {
      // Assess simultaneous alternatives before checking which command has the actor.
      const matched = guardSatisfied(phase);
      phase.guardMatched = matched || phase.guardMatched === true;
      if (!matched) return 'guard';
    }
    return command ? 'actor-busy' : 'none';
  }

  function motionStatus(phase: Phase, tick: number): Phase['status'] {
    const { step, actor } = phase;
    if (step.kind === 'move' || step.kind === 'carry') {
      if (distance(actor, step.target) <= ARRIVED) {
        event(tick / 10, 'arrive', `Number ${actor.number} reaches the target area for step “${step.id}”.`, actor);
        phase.endedAt = tick / 10;
        return 'complete';
      }
      if (tick >= phase.end || (step.kind === 'move') === (actor === owner)) {
        phase.endedAt = tick / 10;
        phase.blocker = tick >= phase.end ? 'target-not-reached' : step.kind === 'move' ? 'possession-gained' : 'possession-lost';
        return 'expired';
      }
    } else if (tick >= phase.end) {
      phase.endedAt = tick / 10;
      return 'complete';
    }
    return 'active';
  }

  function passAim(phase: Phase, receiver: Body, command?: Phase) {
    let aim = phase.step.target;
    // An explicit lead point is played as authored. For a pass to the feet of
    // an already moving receiver, lead along their velocity without exceeding
    // the distance left in their move.
    if (command?.step.kind === 'move' && distance(aim, receiver) <= RECEIVE_RADIUS) {
      const speed = Math.hypot(receiver.vx, receiver.vy);
      const time = distance(ball, aim) / PASS_SPEED;
      const leadTime = speed ? Math.min(time, 0.45, distance(receiver, command.step.target) / speed) : 0;
      aim = onPitch({ x: aim.x + receiver.vx * leadTime, y: aim.y + receiver.vy * leadTime });
    }
    const dx = aim.x - ball.x;
    const dy = aim.y - ball.y;
    const gap = Math.hypot(dx, dy);
    return gap ? { x: aim.x - dy / gap * condition.passError, y: aim.y + dx / gap * condition.passError } : aim;
  }

  function release(phase: Phase, time: number, commands: Map<Body, Phase>) {
    const { step, actor } = phase;
    if (step.kind === 'pass') {
      const receiver = byId.get(step.targetId!);
      if (!receiver) throw new Error(`Unknown pass receiver: ${step.targetId}`);
      const secondLast = away.map(p => p.x).sort((a, b) => b - a)[1];
      if (receiver.x > Math.max(secondLast, ball.x, LENGTH / 2) + EPSILON) {
        phase.status = 'expired';
        phase.endedAt = time;
        phase.blocker = 'offside';
        event(time, 'offside', `Number ${receiver.number} is offside when the ball is released.`, receiver);
        lose('intercepted', ball);
        return;
      }
      flight = { aim: passAim(phase, receiver, commands.get(receiver)), phase, receiver };
      event(time, 'pass', `Number ${actor.number} passes to number ${receiver.number}.`, actor);
    } else {
      const goalAngle = Math.abs(Math.atan2(GOAL_Y + GOAL_HALF - actor.y, LENGTH - actor.x)
        - Math.atan2(GOAL_Y - GOAL_HALF - actor.y, LENGTH - actor.x));
      const closest = Math.min(...away.map(p => distance(actor, p)));
      quality = 0.10 + 0.40 * clamp(1 - distance(actor, step.target) / 52)
        + 0.32 * clamp(goalAngle / 0.52) + 0.18 * clamp(closest / 7);
      flight = { aim: step.target, phase, receiver: null };
      event(time, 'shot', `Number ${actor.number} shoots.`, actor);
    }
    recordProgress(actor.x);
    phase.status = 'flight';
    owner = undefined;
  }

  function advancePossession(time: number, previous: Map<Body, Point>, from: Point, holder: Body, startFraction = 0) {
    ball = coords(holder);
    if (timeTick(time) >= reactionTick) {
      let tackle = Infinity;
      let tackler: Body | undefined;
      for (const defender of away) {
        const defenderStart = lerp(previous.get(defender)!, defender, startFraction);
        const t = firstTouch(from, ball, defenderStart, defender, 0.95);
        if (t < tackle) {
          tackle = t;
          tackler = defender;
        }
      }
      if (tackler) {
        lose('intercepted', lerp(from, ball, tackle), tackler);
        const tackleFraction = startFraction + tackle * (1 - startFraction);
        event(time + tackleFraction * DT, 'tackle', `Opponent number ${tackler.number} wins the ball.`, tackler);
      }
    }
    recordProgress(ball.x);
  }

  function advanceBall(time: number, previous: Map<Body, Point>, heldBall: Point, commands: Map<Body, Phase>) {
    const active = flight;
    if (active) {
      const { aim, receiver, phase } = active;
      const gap = distance(heldBall, aim);
      const speed = receiver ? PASS_SPEED : SHOT_SPEED;
      const flightFraction = Math.min(1, gap / (speed * DT));
      const next = gap <= speed * DT ? aim : lerp(heldBall, aim, speed * DT / gap);
      const exit = firstPitchExit(heldBall, next);
      const contact = (player: Body, radius: number) => {
        const from = previous.get(player)!;
        return firstTouch(heldBall, next, from, lerp(from, player, flightFraction), radius);
      };
      let interception = Infinity;
      let interceptor: Body | undefined;
      for (const defender of away) {
        const t = contact(defender, defender.role === 'GK' ? 1.05 : receiver ? 0.80 : 0.70);
        if (t < interception) {
          interception = t;
          interceptor = defender;
        }
      }
      const receive = receiver ? contact(receiver, RECEIVE_RADIUS) : Infinity;
      if (receiver && receive < Math.min(interception, exit)) {
        const receiveFraction = receive * flightFraction;
        const receiveTime = time + receiveFraction * DT;
        const receiverAtContact = lerp(previous.get(receiver)!, receiver, receiveFraction);
        owner = receiver;
        phase.status = 'complete';
        phase.endedAt = receiveTime;
        flight = undefined;
        event(receiveTime, 'receive', `Number ${receiver.number} receives the pass.`, receiver);
        const run = commands.get(receiver);
        if (run?.step.kind === 'move' && distance(receiverAtContact, run.step.target) > ARRIVED) {
          run.status = 'expired';
          run.endedAt = receiveTime;
          run.blocker = 'possession-gained';
        }
        advancePossession(time, previous, receiverAtContact, receiver, receiveFraction);
      } else if (interceptor && interception < exit) {
        const point = lerp(heldBall, next, interception);
        const contactTime = time + interception * flightFraction * DT;
        if (receiver) {
          phase.status = 'expired'; phase.endedAt = contactTime; phase.blocker = 'pass-incomplete';
          lose('intercepted', point, interceptor);
          event(contactTime, 'interception', `Opponent number ${interceptor.number} intercepts the pass.`, interceptor);
        } else {
          phase.status = 'complete'; phase.endedAt = contactTime;
          const keeper = interceptor.role === 'GK';
          ball = point;
          flight = undefined;
          outcome = 'shot';
          quality *= keeper ? 0.30 : 0.18;
          event(contactTime, keeper ? 'save' : 'block', `Opponent number ${interceptor.number} stops the shot.`, interceptor);
        }
      } else if (exit < Infinity) {
        phase.status = 'expired'; phase.endedAt = time + exit * flightFraction * DT; phase.blocker = 'pass-incomplete';
        lose('out', lerp(heldBall, next, exit));
        event(time + exit * flightFraction * DT, 'out', 'The ball leaves the pitch.');
      } else {
        ball = coords(next);
        if (gap <= speed * DT) {
          if (receiver) {
            phase.status = 'expired'; phase.endedAt = time + flightFraction * DT; phase.blocker = 'pass-incomplete';
            lose('incomplete', ball);
            event(time + flightFraction * DT, 'incomplete', 'The ball reaches the target area, but the intended receiver does not make contact.');
          } else {
            phase.status = 'complete'; phase.endedAt = time + flightFraction * DT;
            flight = undefined;
            outcome = 'shot';
            event(time + flightFraction * DT, 'shot_end', 'The shot reaches the goal line.');
          }
        }
      }
    } else if (owner) advancePossession(time, previous, heldBall, owner);
  }

  event(0, 'start', `Number ${owner.number} has possession.`, owner);
  frame(0);
  for (let tick = 0; tick <= MAX_TICKS && !outcome; tick++) {
    const time = tick / 10;
    const commands = new Map<Body, Phase>();
    for (const phase of phases) if (phase.status === 'active') {
      phase.status = motionStatus(phase, tick);
      if (phase.status === 'active') commands.set(phase.actor, phase);
    }
    let kick: Phase | undefined;
    // Resolve already-complete-at-activation phases before issuing commands,
    // allowing dependencies to appear in any array order within the program.
    let resolved = true;
    while (resolved) {
      resolved = false;
      for (const phase of phases) {
        if (phase.status !== 'pending' || phase.startedAt !== null || tick < phase.start) continue;
        if (tick > phase.end) {
          phase.status = 'expired';
          continue;
        }
        const command = commands.get(phase.actor) ?? (phase.actor === kick?.actor ? kick : undefined);
        const blocker = startBlocker(phase, command, time);
        // Keep a confirmed opportunity visible if the cue later closes while the actor waits.
        if (blocker !== 'guard' || !phase.guardMatched) phase.blocker = blocker;
        if (blocker !== 'none') continue;
        phase.startedAt = time;
        if (phase.step.kind === 'hold') phase.holdStartedWithBall = phase.actor === owner;
        event(time, 'step', `Step “${phase.step.id}” starts: ${phase.step.kind}.`, phase.actor);
        if (phase.step.kind === 'pass' || phase.step.kind === 'shoot') {
          kick = phase;
        } else {
          phase.status = motionStatus(phase, tick);
          if (phase.status === 'complete') resolved = true;
          if (phase.status === 'active') commands.set(phase.actor, phase);
        }
      }
    }
    if (kick) release(kick, time, commands);
    if (outcome) {
      frame(time);
      break;
    }
    if (tick === MAX_TICKS || (tick >= horizon && !flight)) break;
    const targets = new Map([...commands].map(([actor, phase]) => [actor, coords(destination(phase))]));
    const previous = new Map(bodies.map(player => [player, coords(player)]));
    const heldBall = ball;
    for (const player of bodies) {
      const target = targets.get(player);
      if (target && commands.get(player)?.step.kind !== 'hold') {
        advance(player, target, speedLimit(player, player === owner, condition.pace));
      } else {
        player.vx = 0;
        player.vy = 0;
      }
    }
    advanceBall(time, previous, heldBall, commands);
    duration = (tick + 1) / 10;
    frame(duration);
  }
  const retained = !outcome && owner?.team === 'home';
  if (!outcome) {
    outcome = retained && homePhases.some(phase => phase.status === 'complete') ? 'retained' : 'incomplete';
    if (outcome === 'incomplete') event(duration, 'incomplete', 'The move did not finish within the simulation time limit.');
  }
  function skippedBlocker(phase: Phase): ExecutionBlocker | undefined {
    if (phase.startedAt !== null) return;
    if (phase.dependency && skippedBlocker(phase.dependency)) return 'branch-skipped';
    if (phase.guardMatched === false) return 'guard';
  }
  const execution = homePhases.map<StepExecution>(phase => {
    const skipped = skippedBlocker(phase);
    const status = phase.status === 'complete' ? 'completed' : skipped ? 'skipped' : phase.startedAt === null ? 'not-started' : 'unfinished';
    const blocker = status === 'completed' ? 'none' : skipped ?? (phase.blocker !== 'none' ? phase.blocker
      : phase.startedAt === null ? 'time-window' : turnover ? 'possession-lost' : 'episode-ended');
    return { stepId: phase.step.id, actorId: phase.actor.id, kind: phase.step.kind, status, blocker,
      startedAt: phase.startedAt, endedAt: phase.startedAt === null ? null : Number((phase.endedAt ?? duration).toFixed(3)),
      ...(status === 'completed' && phase.holdStartedWithBall ? { possessionHold: true } : {}) };
  });
  const result = { frames, events, execution, outcome, quality, retained, progress, turnover, duration };
  return { ...result, utility: utilityFor(session, result) };
}
