import * as fc from 'fast-check';
import {
  DEFAULT_OPTIONS,
  MODE_LABELS,
  type ActionKind,
  type AnalysisOptions,
  type AnalysisResult,
  type Condition,
  type Counterexample,
  type DefenseMode,
  type Frame,
  type Plan,
  type Player,
  type Point,
  type Recommendation,
  type Scenario,
  type SimEvent,
  type Simulation,
} from './domain';

const LENGTH = 105;
const WIDTH = 68;
const GOAL_Y = WIDTH / 2;
const GOAL_HALF = 3.66;
const STEP = 0.1;
const MAX_TICKS = 80;
const ACCELERATION = 4.65;
const VELOCITY_STEP = ACCELERATION * STEP;
const MODES: DefenseMode[] = ['press', 'protect', 'track'];

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(value, max));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const inPitch = (point: Point) => ({ x: clamp(point.x, 0, LENGTH), y: clamp(point.y, 0, WIDTH) });
const keeper = (player: Player) => player.role === 'GK';

function focusPlayer(scenario: Scenario): Player {
  const focus = scenario.players.find(player => player.id === scenario.focusId && player.team === 'home');
  if (!focus) throw new Error('The scenario has no home player in possession.');
  return focus;
}

export function generatePlans(scenario: Scenario, options: AnalysisOptions): Plan[] {
  const focus = focusPlayer(scenario);
  const players = scenario.players.filter(player => player.team === 'home' && player !== focus && !keeper(player));
  const inside = Math.sign(GOAL_Y - focus.y) || -1;
  const box = { x: Math.max(91, focus.x), y: GOAL_Y };
  const boxRunners = [...players].sort((a, b) =>
    distance(a, box) - distance(b, box) + (a.role === 'ST' ? -6 : 0) - (b.role === 'ST' ? -6 : 0));
  const edge = { x: Math.min(89, focus.x + 2), y: GOAL_Y - inside * 5 };
  const supporting = [...players].sort((a, b) => distance(a, edge) - distance(b, edge));
  const back = [...players].sort((a, b) =>
    distance(a, focus) - distance(b, focus)
    + (a.x > focus.x + 1 ? 18 : 0) - (b.x > focus.x + 1 ? 18 : 0));

  const plans: Plan[] = [];
  function add(kind: ActionKind, key: string, label: string, description: string, target: Point, release: number, receiver?: Player) {
    if (!options.allowedActions.includes(kind)) return;
    const receiverId = receiver?.id;
    plans.push({ id: `${kind}-${key}${receiverId === undefined ? '' : `-${receiverId}`}`,
      kind, label, description, target: inPitch(target), receiverId, release });
  }

  const [striker, backupRunner] = boxRunners;
  const farRunner = boxRunners.find(player => player !== striker && player.x >= focus.x + 3
    && Math.sign(player.y - GOAL_Y) === inside);
  const secondRunner = farRunner ?? backupRunner;
  if (striker) {
    const near = { x: Math.min(99, Math.max(striker.x + 4.5, focus.x + 10)), y: striker.y + clamp(GOAL_Y - striker.y, -3, 3) };
    add('cross', 'early', 'Early low cross', `Send a low cross for number ${striker.number} before the defense settles.`, near, 0.4, striker);
    add('cross', 'late', 'Carry, then cross', `Advance down the flank, then play a low cross into the path of number ${striker.number}.`, near, 0.9, striker);
  }
  if (secondRunner) {
    const far = { x: Math.min(98, secondRunner.x + 4), y: secondRunner.y + clamp(GOAL_Y - secondRunner.y, -4, 4) };
    add('cross', 'second', farRunner ? 'Low cross to the far post' : 'Low cross to the second receiver', `Bypass the near post and find number ${secondRunner.number} moving toward goal.`, far, 0.6, secondRunner);
  }

  add('cutin', 'quick', 'Quick cut inside and shoot', 'Take the first touch inside and shoot if space opens.',
    { x: focus.x + 9, y: focus.y + inside * Math.min(11, Math.abs(focus.y - GOAL_Y)) }, 2.2);
  add('cutin', 'central', 'Carry farther inside', 'Carry farther inside to improve the shooting angle.',
    { x: focus.x + 12, y: focus.y + inside * Math.min(17, Math.abs(focus.y - GOAL_Y)) }, 3);

  for (const [index, receiver] of supporting.filter(player => player !== striker).slice(0, 2).entries()) {
    const target = { x: Math.min(94, receiver.x + 2), y: receiver.y + clamp(GOAL_Y - receiver.y, -1.5, 1.5) };
    add('cutback', String(index + 1), index === 0 ? 'Cutback to the edge of the box' : 'Cutback to the second receiver',
      `Advance toward the byline, then cut the ball back to number ${receiver.number}.`, target, index === 0 ? 1.35 : 1.55, receiver);
  }

  for (const [index, receiver] of back.slice(0, 2).entries()) {
    const target = receiver.role === 'FB' && options.holdFullback ? receiver : { x: receiver.x + 0.8, y: receiver.y };
    add('recycle', String(index + 1), index === 0 ? 'Recycle to nearby support' : 'Recycle to the second receiver',
      `Pass to number ${receiver.number} to keep possession for the next attack.`, target, 0.2 + index * 0.15, receiver);
  }
  return plans;
}

interface Body extends Player {
  vx: number;
  vy: number;
  previousX: number;
  previousY: number;
  start: Point;
}

interface Flight {
  kind: 'pass' | 'shot';
  target: Point;
  speed: number;
}

function advance(body: Body, destination: Point, speed: number) {
  body.previousX = body.x;
  body.previousY = body.y;
  const target = inPitch(destination);
  const remaining = distance(body, target);
  const desiredSpeed = Math.min(speed, Math.sqrt(2 * ACCELERATION * remaining));
  const vx = remaining ? (target.x - body.x) * desiredSpeed / remaining : 0;
  const vy = remaining ? (target.y - body.y) * desiredSpeed / remaining : 0;
  const acceleration = Math.hypot(vx - body.vx, vy - body.vy);
  const scale = acceleration ? Math.min(1, VELOCITY_STEP / acceleration) : 0;
  let nextVx = body.vx + (vx - body.vx) * scale;
  let nextVy = body.vy + (vy - body.vy) * scale;

  // Reserve the distance needed to stop over subsequent ticks after the proposed move.
  const nextSpeed = Math.hypot(nextVx, nextVy);
  const brakeTicks = Math.max(0, Math.ceil(nextSpeed / VELOCITY_STEP) - 1);
  const brakeDistance = STEP * brakeTicks * (nextSpeed - VELOCITY_STEP * (brakeTicks + 1) / 2);
  const stopTime = STEP + (nextSpeed ? brakeDistance / nextSpeed : 0);
  const stopX = body.x + nextVx * stopTime;
  const stopY = body.y + nextVy * stopTime;
  if (stopX < Math.min(0, body.x) || stopX > Math.max(LENGTH, body.x)
    || stopY < Math.min(0, body.y) || stopY > Math.max(WIDTH, body.y)) {
    // An incoming velocity may make the line unavoidable. Keep braking through the runoff.
    const currentSpeed = Math.hypot(body.vx, body.vy);
    const braking = currentSpeed ? Math.max(0, 1 - VELOCITY_STEP / currentSpeed) : 0;
    nextVx = body.vx * braking;
    nextVy = body.vy * braking;
  }
  body.vx = nextVx;
  body.vy = nextVy;
  body.x += nextVx * STEP;
  body.y += nextVy * STEP;
}

function isOnPitch(point: Point): boolean {
  return point.x >= 0 && point.x <= LENGTH && point.y >= 0 && point.y <= WIDTH;
}

function firstPitchExit(start: Point, end: Point): number {
  const x = end.x < 0 ? start.x / (start.x - end.x) : end.x > LENGTH ? (LENGTH - start.x) / (end.x - start.x) : Infinity;
  const y = end.y < 0 ? start.y / (start.y - end.y) : end.y > WIDTH ? (WIDTH - start.y) / (end.y - start.y) : Infinity;
  return Math.min(x, y);
}

function pointAlong(start: Point, end: Point, fraction: number): Point {
  return { x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction };
}

// Ball and player both move during this tick. Solve for their first contact in relative coordinates.
function contact(start: Point, end: Point, body: Body, radius: number): number {
  const ox = start.x - body.previousX;
  const oy = start.y - body.previousY;
  const dx = end.x - start.x - (body.x - body.previousX);
  const dy = end.y - start.y - (body.y - body.previousY);
  const c = ox * ox + oy * oy - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  const b = ox * dx + oy * dy;
  const discriminant = b * b - a * c;
  if (a === 0 || b >= 0 || discriminant < 0) return Infinity;
  const entry = (-b - Math.sqrt(discriminant)) / a;
  return entry >= 0 && entry <= 1 ? entry : Infinity;
}

function segmentDistance(start: Point, end: Point, point: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const square = dx * dx + dy * dy;
  const fraction = square ? clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / square) : 0;
  return Math.hypot(point.x - start.x - dx * fraction, point.y - start.y - dy * fraction);
}

function shotSpace(shooter: Player, away: Player[]): { quality: number; target: Point } {
  const opening = Math.atan2(GOAL_Y + GOAL_HALF - shooter.y, Math.max(0.1, LENGTH - shooter.x))
    - Math.atan2(GOAL_Y - GOAL_HALF - shooter.y, Math.max(0.1, LENGTH - shooter.x));
  const proximity = clamp(1 - (distance(shooter, { x: LENGTH, y: GOAL_Y }) - 8) / 34);
  const angle = clamp(opening / 0.52);
  const pressure = Math.min(...away.filter(player => !keeper(player)).map(player => distance(player, shooter)), 8);
  let clearance = -1;
  let target = { x: LENGTH, y: GOAL_Y };
  for (const offset of [0, -2.65, 2.65]) {
    const aim = { x: LENGTH, y: GOAL_Y + offset };
    const lane = Math.min(4, ...away
      .filter(player => player.x >= shooter.x - 0.1)
      .map(player => segmentDistance(shooter, aim, player) - (keeper(player) ? 1 : 0.65)));
    if (lane > clearance) {
      clearance = lane;
      target = aim;
    }
  }
  const quality = clamp((0.07 + 0.47 * proximity + 0.32 * angle + 0.14 * clamp(pressure / 6))
    * (0.47 + 0.53 * clamp((clearance + 0.45) / 2.8)));
  return { quality, target };
}

function defenseTarget(
  player: Body, ball: Point, mark: Body | undefined, chaser: Body | undefined, condition: Condition, time: number,
): Point {
  if (time < condition.reaction) return player.start;
  if (keeper(player)) {
    return { x: clamp(103.3 - (ball.x - 80) * 0.06, 100, 103.5), y: GOAL_Y + clamp((ball.y - GOAL_Y) * 0.2, -3, 3) };
  }
  const shift = clamp((ball.x - player.start.x + 9) * 0.16, -3, 5);
  if (condition.mode === 'press') {
    if (player === chaser) return ball;
    return { x: player.start.x + shift * 0.65, y: player.start.y + clamp((ball.y - player.start.y) * 0.14, -4, 4) };
  }
  if (condition.mode === 'track' && mark) {
    const follow = clamp(0.25 + condition.marking * 0.33);
    return { x: player.start.x + clamp(mark.x + 1 - player.start.x, -10, 10) * follow,
      y: player.start.y + clamp(mark.y - player.start.y, -10, 10) * follow };
  }
  return { x: player.start.x + shift * condition.cover,
    y: player.start.y + clamp((GOAL_Y - player.start.y) * 0.26 * condition.cover, -6, 6) };
}

function attackTarget(player: Body, ball: Point, initialBall: Point, holdFullback: boolean): Point {
  if (keeper(player) || player.role === 'CB' || (holdFullback && player.role === 'FB')) return player.start;
  const shift = clamp((ball.x - initialBall.x) * 0.3 + 2.4, -3, 7);
  if (player.role === 'FB') return { x: player.start.x + shift + 3, y: player.start.y };
  const width = player.role === 'W' ? 2 : 0.5;
  return { x: player.start.x + shift, y: player.start.y + clamp((GOAL_Y - player.start.y) * 0.17, -width, width) };
}

export function simulate(
  scenario: Scenario, plan: Plan, condition: Condition, capture = true,
  { holdFullback }: Pick<AnalysisOptions, 'holdFullback'> = DEFAULT_OPTIONS,
): Simulation {
  const focusId = focusPlayer(scenario).id;
  const bodies = scenario.players.map<Body>(player => {
    const vx = player.vx ?? 0;
    const vy = player.vy ?? 0;
    const scale = Math.min(1, 7.5 / (Math.hypot(vx, vy) || 1));
    const start = inPitch(player);
    return { ...player, ...start, start, vx: vx * scale, vy: vy * scale, previousX: start.x, previousY: start.y };
  });
  const focus = bodies.find(body => body.id === focusId)!;
  const recipient = bodies.find(body => body.id === plan.receiverId && body.team === 'home' && body !== focus);
  const holdsRecipient = holdFullback && recipient?.role === 'FB';
  const away = bodies.filter(body => body.team === 'away');
  const outfield = away.filter(body => !keeper(body));
  const homeRunners = bodies.filter(body => body.team === 'home' && !keeper(body));
  const marks = away.map(defender => homeRunners.reduce<Body | undefined>((closest, runner) =>
    !closest || distance(defender, runner) < distance(defender, closest) ? runner : closest, undefined));
  const wing = Math.sign(focus.y - GOAL_Y) || 1;
  const carryTarget = plan.kind === 'cutin' ? plan.target : inPitch({
    x: focus.x + 1 + plan.release * (plan.kind === 'cutback' ? 4.6 : 3.3),
    y: focus.y + wing * (plan.kind === 'cutback' ? 0.2 : 0.8),
  });

  const frames: Frame[] = [];
  const events: SimEvent[] = [];
  let ball = inPitch(scenario.ball);
  let owner: Body | undefined = focus;
  let finishAt = Infinity;
  let flight: Flight | undefined;
  let outcome: Simulation['outcome'] | undefined;
  let quality = 0;
  let progress = 0;
  let duration = 0;

  function frame(time: number) {
    if (!capture) return;
    frames.push({ time, ball: { ...ball }, ownerId: owner?.id ?? null,
      players: bodies.map(({ start: _start, previousX: _x, previousY: _y, ...player }) => player) });
  }
  function event(time: number, type: string, message: string, playerId?: number) {
    events.push({ time, type, message, playerId });
  }
  function ballOut(time: number, start: Point, end: Point, exit: number) {
    ball = inPitch(pointAlong(start, end, exit));
    owner = undefined;
    flight = undefined;
    outcome = 'out';
    event(time, 'out', 'The ball leaves the pitch.');
  }
  function recordProgress(x: number) {
    progress = Math.max(progress, clamp((x - scenario.ball.x) / Math.max(1, LENGTH - scenario.ball.x)));
  }
  function release(time: number) {
    if (!recipient) {
      outcome = 'incomplete';
      owner = undefined;
      event(time, 'incomplete', 'The pass has no available receiver.');
      return;
    }
    const line = away.map(player => player.x).sort((a, b) => b - a)[1] ?? LENGTH;
    if (recipient.x > Math.max(line, ball.x, LENGTH / 2) + 0.05) {
      outcome = 'intercepted';
      owner = undefined;
      event(time, 'offside', `Number ${recipient.number} is offside when the ball is released.`, recipient.id);
      return;
    }
    const speed = plan.kind === 'cross' ? 22 : plan.kind === 'cutback' ? 19 : 20;
    const travel = distance(ball, recipient) / speed;
    const targetDistance = distance(recipient, plan.target);
    const projected = Math.min(targetDistance, Math.hypot(recipient.vx, recipient.vy) * travel + 1.2 * travel * travel);
    const fraction = targetDistance > 0 ? projected / targetDistance : 0;
    const aim = { x: recipient.x + (plan.target.x - recipient.x) * fraction,
      y: recipient.y + (plan.target.y - recipient.y) * fraction };
    flight = { kind: 'pass', target: holdsRecipient ? recipient.start : aim, speed };
    owner = undefined;
    event(time, 'pass', `Pass into the path of number ${recipient.number}.`, focus.id);
  }
  function shoot(time: number, shooter: Body) {
    const shot = shotSpace(shooter, away);
    quality = shot.quality;
    recordProgress(shooter.x);
    flight = { kind: 'shot', target: shot.target, speed: 27 };
    owner = undefined;
    event(time, 'shot', `Number ${shooter.number} shoots.`, shooter.id);
  }

  event(0, 'start', `Number ${focus.number} has possession.`, focus.id);
  frame(0);
  if (plan.release <= 0) {
    if (plan.kind === 'cutin') shoot(0, focus);
    else release(0);
  }
  for (let tick = 1; tick <= MAX_TICKS && !outcome; tick += 1) {
    const time = tick / 10;
    duration = time;
    const chaser = condition.mode === 'press' ? outfield.reduce<Body | undefined>((closest, defender) =>
      !closest || distance(defender, ball) < distance(closest, ball) ? defender : closest, undefined) : undefined;
    const defensive = away.map((player, index) => defenseTarget(player, ball, marks[index], chaser, condition, time));
    for (const player of bodies) {
      if (player.team === 'away') continue;
      let target = attackTarget(player, ball, scenario.ball, holdFullback);
      if (player === owner) target = player === focus ? carryTarget : player;
      else if (player === recipient && !holdsRecipient) target = flight?.kind === 'pass' ? flight.target : plan.target;
      const speed = keeper(player) ? 4.8 : player === owner ? 6.4 : 7.2;
      advance(player, target, speed);
    }
    for (const [index, player] of away.entries()) {
      const speed = keeper(player) ? 5.3 : condition.mode === 'press' ? 7.35 : 6.4;
      advance(player, defensive[index], speed);
    }

    for (const player of bodies) {
      if (!isOnPitch(player) && isOnPitch({ x: player.previousX, y: player.previousY })) {
        event(time, 'player_runoff', `Number ${player.number} runs off the pitch through momentum and continues slowing down.`, player.id);
      }
    }

    if (flight) {
      const remaining = distance(ball, flight.target);
      const fraction = remaining ? Math.min(1, flight.speed * STEP / remaining) : 1;
      const next = fraction === 1 ? flight.target : pointAlong(ball, flight.target, fraction);
      const exit = firstPitchExit(ball, next);
      let firstContact = Infinity;
      let interceptor: Body | undefined;
      for (const defender of away) {
        const radius = keeper(defender) ? 0.92 : flight.kind === 'shot' ? 0.62 : 0.84;
        const entry = contact(ball, next, defender, radius);
        if (entry < firstContact) {
          firstContact = entry;
          interceptor = defender;
        }
      }
      const reception = recipient && flight.kind === 'pass' ? contact(ball, next, recipient, 1.12) : Infinity;
      if (recipient && reception < Math.min(firstContact, exit)) {
        const receivedAt = inPitch(pointAlong(ball, next, reception));
        const receiverExit = firstPitchExit(receivedAt, recipient);
        event(time, 'receive', `Number ${recipient.number} receives the pass.`, recipient.id);
        if (receiverExit < Infinity) {
          ballOut(time, receivedAt, recipient, receiverExit);
        } else {
          ball = { x: recipient.x, y: recipient.y };
          owner = recipient;
          recordProgress(ball.x);
          flight = undefined;
          if (plan.kind === 'cross' || plan.kind === 'cutback') finishAt = time + 0.2;
          else outcome = 'received';
        }
      } else if (interceptor && firstContact < exit) {
        ball = inPitch(pointAlong(ball, next, firstContact));
        if (flight.kind === 'shot') {
          event(time, keeper(interceptor) ? 'save' : 'block',
            keeper(interceptor) ? 'The goalkeeper makes contact with the shot.' : `Number ${interceptor.number} blocks the shot.`, interceptor.id);
          outcome = 'shot';
        } else {
          owner = interceptor;
          event(time, 'interception', `Opponent number ${interceptor.number} intercepts the pass.`, interceptor.id);
          outcome = 'intercepted';
        }
        flight = undefined;
      } else if (exit < Infinity) {
        ballOut(time, ball, next, exit);
      } else {
        ball = next;
        if (fraction === 1) {
          outcome = flight.kind === 'shot' ? 'shot' : 'incomplete';
          event(time, flight.kind === 'shot' ? 'shot_end' : 'incomplete',
            flight.kind === 'shot' ? 'The shot reaches the goal line.' : 'The ball reaches the passing target, but the receiver does not make contact.');
        }
      }
    } else if (owner) {
      const next: Point = { x: owner.x, y: owner.y };
      const exit = firstPitchExit(ball, next);
      const tackler: Body | undefined = time >= condition.reaction ? outfield.find(defender => contact(ball, next, defender,
        condition.mode === 'press' ? 1.35 : 1.04) < exit) : undefined;
      if (tackler) {
        ball = inPitch(tackler);
        owner = tackler;
        outcome = 'intercepted';
        event(time, 'tackle', `Opponent number ${tackler.number} wins the ball.`, tackler.id);
      } else if (exit < Infinity) {
        ballOut(time, ball, next, exit);
      } else {
        ball = next;
        recordProgress(ball.x);
        if (owner === focus && time >= plan.release) {
          if (plan.kind === 'cutin') shoot(time, owner);
          else release(time);
        } else if (owner === recipient && time + 1e-6 >= finishAt) {
          shoot(time, owner);
        }
      }
    }
    frame(time);
  }
  if (!outcome) {
    outcome = flight?.kind === 'shot' ? 'shot' : 'incomplete';
    if (outcome === 'incomplete') event(duration, 'incomplete', 'The move did not finish within the simulation time limit.');
  }
  const retained = outcome === 'received' || (outcome === 'incomplete' && owner?.team === 'home');
  const turnover = outcome === 'intercepted' || outcome === 'out' || (outcome === 'incomplete' && !retained);
  return { frames, events, outcome, quality, retained, progress, turnover, duration, condition };
}

function sampleCondition(seed: number, mode: DefenseMode, index: number): Condition {
  const modeIndex = MODES.indexOf(mode);
  const sampleSeed = (seed ^ Math.imul(index + 1, 2654435761) ^ Math.imul(modeIndex + 1, 1597334677)) | 0;
  let state = sampleSeed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return { mode, reaction: 0.15 + random() * 0.65, cover: 0.68 + random() * 0.6,
    marking: 0.64 + random() * 0.62, seed: sampleSeed };
}

function utility(result: Simulation, objective: AnalysisOptions['objective']): number {
  if (result.turnover) return 0;
  if (objective === 'retain') {
    if (result.retained) return (result.outcome === 'received' ? 0.72 : 0.42) + 0.28 * result.progress;
    return result.outcome === 'shot' ? 0.16 + 0.29 * result.quality : 0;
  }
  if (result.outcome === 'shot') return 0.27 + 0.73 * result.quality;
  return result.retained ? 0.15 + 0.28 * result.progress : 0;
}

export function analyzeScenario(
  scenario: Scenario, options: AnalysisOptions, onProgress?: (completed: number, total: number) => void,
): AnalysisResult {
  if (!Number.isSafeInteger(options.samplesPerMode) || options.samplesPerMode < 1) {
    throw new Error('The sample count for each defensive response must be a positive integer.');
  }
  const started = performance.now();
  const plans = generatePlans(scenario, options);
  const conditions = MODES.map(mode => Array.from({ length: options.samplesPerMode }, (_, index) =>
    sampleCondition(options.seed, mode, index)));
  const samples = MODES.length * options.samplesPerMode;
  const totalRuns = plans.length * samples;
  let completedRuns = 0;
  onProgress?.(0, totalRuns);
  const all = plans.map<Recommendation>(plan => {
    let shots = 0;
    let turnovers = 0;
    let completed = 0;
    let quality = 0;
    const runs: { condition: Condition; utility: number }[] = [];
    const byMode = conditions.map((modeConditions, index) => {
      let modeShots = 0;
      let modeTurnovers = 0;
      let modeQuality = 0;
      let modeUtility = 0;
      for (const condition of modeConditions) {
        const result = simulate(scenario, plan, condition, false, options);
        const score = utility(result, options.objective);
        if (result.outcome === 'shot') modeShots += 1;
        if (result.turnover) modeTurnovers += 1;
        if (result.outcome === 'received' || result.outcome === 'shot') completed += 1;
        modeQuality += result.quality;
        modeUtility += score;
        runs.push({ condition, utility: score });
        onProgress?.(++completedRuns, totalRuns);
      }
      shots += modeShots;
      turnovers += modeTurnovers;
      quality += modeQuality;
      return { mode: MODES[index], samples: modeConditions.length, shots: modeShots,
        turnovers: modeTurnovers, quality: modeQuality / modeConditions.length, utility: modeUtility / modeConditions.length };
    });
    const mean = runs.reduce((sum, run) => sum + run.utility, 0) / samples;
    const worstMode = byMode.reduce((worst, mode) => mode.utility < worst.utility ? mode : worst);
    const example = runs.reduce((closest, run) =>
      Math.abs(run.utility - mean) < Math.abs(closest.utility - mean) ? run : closest);
    const worst = runs.reduce((lowest, run) => run.utility < lowest.utility ? run : lowest);
    const reason = shots > 0
      ? `${shots} shots and ${turnovers} turnovers across ${samples} trials.`
      : `${completed} completed moves and ${turnovers} turnovers across ${samples} trials.`;
    const caveat = `Lowest mean score against “${MODE_LABELS[worstMode.mode]}”. Scores are simulation indices.`;
    return { plan, samples, shots, turnovers, completed, quality: clamp(quality / samples),
      robustness: clamp(worstMode.utility), score: clamp(mean * 0.75 + worstMode.utility * 0.25),
      byMode: byMode.map(({ utility: _utility, ...mode }) => mode),
      example: simulate(scenario, plan, example.condition, true, options),
      worst: simulate(scenario, plan, worst.condition, true, options),
      reason, caveat };
  }).sort((a, b) => b.score - a.score);
  const recommendations = all.filter((item, index) =>
    all.findIndex(other => other.plan.kind === item.plan.kind) === index).slice(0, 3);
  return { recommendations, all, totalRuns, elapsedMs: performance.now() - started, seed: options.seed };
}

const variation = fc.record({
  firstX: fc.integer({ min: -5, max: 5 }),
  firstY: fc.integer({ min: -5, max: 5 }),
  secondX: fc.integer({ min: -5, max: 5 }),
  secondY: fc.integer({ min: -5, max: 5 }),
  reactionShift: fc.integer({ min: -3, max: 3 }),
  modeIndex: fc.integer({ min: 0, max: MODES.length - 1 }),
  conditionIndex: fc.integer({ min: 0, max: 15 }),
});
type Variation = ReturnType<typeof variation.generate>['value'];

export function findCounterexample(scenario: Scenario, recommendation: Recommendation, options: AnalysisOptions): Counterexample {
  const base = { found: false, original: scenario, changes: [], numRuns: 0, numShrinks: 0, seed: options.seed };
  const alternatives = generatePlans(scenario, options).filter(plan => plan.kind !== recommendation.plan.kind);
  const defenders = scenario.players.filter(player => player.team === 'away' && !keeper(player));
  if (alternatives.length === 0 || defenders.length === 0) {
    return { ...base, message: 'There are not enough alternative plans or defenders to search for a counterexample under these constraints.' };
  }
  const focus = focusPlayer(scenario);
  const plan = recommendation.plan;
  const potentialBlockers = [...defenders].sort((a, b) =>
    segmentDistance(focus, plan.target, a) - segmentDistance(focus, plan.target, b));
  const [first, second] = potentialBlockers;
  const validBase = new Map<string, number>();

  function evaluate(change: Variation, capture = false) {
    const mode = MODES[change.modeIndex];
    const baseCondition = sampleCondition(options.seed, mode, change.conditionIndex);
    const reaction = clamp(baseCondition.reaction + change.reactionShift * 0.1, 0.05, 1.1);
    const condition = { ...baseCondition, reaction };
    const players = scenario.players.map(player => {
      if (player.id === first.id) return { ...player, ...inPitch({ x: player.x + change.firstX, y: player.y + change.firstY }) };
      if (player.id === second?.id) return { ...player, ...inPitch({ x: player.x + change.secondX, y: player.y + change.secondY }) };
      return player;
    });
    const changes: string[] = [];
    for (const defender of [first, second]) {
      if (!defender) continue;
      const changed = players.find(player => player.id === defender.id)!;
      const dx = changed.x - defender.x;
      const dy = changed.y - defender.y;
      if (dx || dy) changes.push(`Opponent number ${defender.number}: longitudinal shift ${signed(dx)} m, lateral shift ${signed(dy)} m`);
    }
    if (change.reactionShift) changes.push(`Defensive reaction delay ${signed(reaction - baseCondition.reaction)} s`);
    if (!changes.length) return undefined;

    const variant: Scenario = { ...scenario, id: `${scenario.id}-training-variant`,
      title: `${scenario.title} · Training variation`, source: 'synthetic', sourceLabel: 'Synthetic training variation', sourceUrl: undefined, players };
    const key = `${mode}:${change.conditionIndex}`;
    let baseline = validBase.get(key);
    if (baseline === undefined) {
      baseline = utility(simulate(scenario, plan, baseCondition, false, options), options.objective);
      validBase.set(key, baseline);
    }
    const selected = simulate(variant, plan, condition, capture, options);
    const selectedScore = utility(selected, options.objective);
    if (baseline - selectedScore < 0.13) return undefined;
    let best: { plan: Plan; simulation: Simulation } | undefined;
    let bestScore = selectedScore + 0.16;
    for (const alternativePlan of alternatives) {
      const simulation = simulate(variant, alternativePlan, condition, false, options);
      const score = utility(simulation, options.objective);
      if ((simulation.outcome === 'received' || simulation.outcome === 'shot') && score > bestScore) {
        best = { plan: alternativePlan, simulation };
        bestScore = score;
      }
    }
    if (!best) return undefined;
    const alternative = capture ? simulate(variant, best.plan, condition, true, options) : best.simulation;
    return { variant, changes, selected, alternative, alternativePlan: best.plan };
  }

  let failure: { error: unknown } | undefined;
  const property = fc.property(variation, change => {
    try {
      return !evaluate(change);
    } catch (error) {
      failure = { error };
      throw error;
    }
  });
  const check = fc.check(property, { seed: options.seed, numRuns: 256 });
  if (failure) throw failure.error;
  const stats = { numRuns: check.numRuns, numShrinks: check.numShrinks, seed: check.seed };
  if (!check.failed || !check.counterexample) {
    return { ...base, ...stats, message: 'No training variation gave an alternative a clear advantage within this search range.' };
  }
  const verified = evaluate(check.counterexample[0], true);
  if (!verified) throw new Error('The minimized counterexample failed reverification.');
  return { found: true, original: scenario, ...verified, ...stats, path: check.counterexamplePath,
    message: 'The alternative scores substantially higher under the same training variation and defensive response.' };
}

function signed(value: number): string {
  const rounded = Number(value.toFixed(2));
  return rounded > 0 ? `+${rounded}` : String(rounded);
}
