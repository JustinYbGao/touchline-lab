import type { Player, Point, Scenario, Team } from '../domain';
import type { AiRevision, AiSession, Step, TacticalPlan } from './contracts';
import { GOAL_HALF, GOAL_Y, GUARDS, LENGTH, MAX_SECONDS, PRIMITIVES, ROLES, WIDTH } from './schema.ts';

function fail(field: string, reason: string): never {
  throw new Error(`${field}: ${reason}`);
}

function object(raw: unknown, field: string, required: readonly string[], optional: readonly string[] = []) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail(field, 'expected an object');
  const value = raw as Record<string, unknown>;
  for (const key of required) if (!Object.hasOwn(value, key)) fail(`${field}.${key}`, 'required');
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) fail(`${field}.${key}`, 'unexpected property');
  }
  return value;
}

function array(raw: unknown, field: string, min: number, max: number): unknown[] {
  if (!Array.isArray(raw) || raw.length < min || raw.length > max) fail(field, `expected ${min}–${max} items`);
  return raw;
}

function text(raw: unknown, field: string, max = 4000): string {
  if (typeof raw !== 'string' || !raw.trim() || Array.from(raw).length > max) fail(field, `expected non-empty text of up to ${max} characters`);
  return raw;
}

function texts(raw: unknown, field: string, min = 0) {
  return array(raw, field, min, 30).map((item, i) => text(item, `${field}[${i}]`));
}

function choice<const T extends string>(raw: unknown, field: string, allowed: readonly T[]): T {
  if (!allowed.some(value => value === raw)) fail(field, `expected one of ${allowed.join(', ')}`);
  return raw as T;
}

function number(raw: unknown, field: string, min: number, max: number, integer = false): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || (integer && !Number.isSafeInteger(raw)) || raw < min || raw > max) {
    fail(field, `expected ${integer ? 'an integer' : 'a finite number'} in [${min}, ${max}]`);
  }
  return raw;
}

const playerId = (raw: unknown, field: string) => number(raw, field, 1, Number.MAX_SAFE_INTEGER, true);
const id = (raw: unknown, field: string) => text(raw, field, 80);

function coordinates(value: Record<string, unknown>, field: string): Point {
  return { x: number(value.x, `${field}.x`, 0, LENGTH), y: number(value.y, `${field}.y`, 0, WIDTH) };
}

function point(raw: unknown, field: string): Point {
  return coordinates(object(raw, field, ['x', 'y']), field);
}

function parsePlayer(raw: unknown, field: string): Player {
  const value = object(raw, field, ['id', 'number', 'team', 'role', 'x', 'y'], ['vx', 'vy']);
  return {
    ...coordinates(value, field),
    id: playerId(value.id, `${field}.id`),
    number: number(value.number, `${field}.number`, 1, 99, true),
    team: choice(value.team, `${field}.team`, ['home', 'away']),
    role: choice(value.role, `${field}.role`, ROLES),
    ...(Object.hasOwn(value, 'vx') ? { vx: number(value.vx, `${field}.vx`, -12, 12) } : {}),
    ...(Object.hasOwn(value, 'vy') ? { vy: number(value.vy, `${field}.vy`, -12, 12) } : {}),
  };
}

function parseScene(raw: unknown): Scenario {
  const value = object(raw, 'scene', ['id', 'title', 'subtitle', 'description', 'source', 'sourceLabel',
    'players', 'ball', 'focusId', 'minute', 'score', 'insight'], ['sourceUrl']);
  const players = array(value.players, 'scene.players', 22, 22).map((item, i) => parsePlayer(item, `scene.players[${i}]`));
  if (new Set(players.map(p => p.id)).size !== players.length) fail('scene.players', 'player IDs must be unique');
  for (const team of ['home', 'away'] as const) {
    const lineup = players.filter(player => player.team === team);
    if (lineup.length !== 11) fail('scene.players', `expected 11 players on ${team}`);
    if (lineup.filter(p => p.role === 'GK').length !== 1) fail('scene.players', `expected one goalkeeper on ${team}`);
  }
  const focusId = playerId(value.focusId, 'scene.focusId');
  const ball = point(value.ball, 'scene.ball');
  const focus = players.find(p => p.id === focusId && p.team === 'home');
  if (!focus || Math.hypot(focus.x - ball.x, focus.y - ball.y) > 1.5) {
    fail('scene.focusId', 'must identify a home player within 1.5 m of the ball');
  }
  return {
    id: id(value.id, 'scene.id'), title: text(value.title, 'scene.title'), subtitle: text(value.subtitle, 'scene.subtitle'),
    description: text(value.description, 'scene.description'), source: choice(value.source, 'scene.source', ['synthetic']),
    sourceLabel: text(value.sourceLabel, 'scene.sourceLabel'), players, ball, focusId,
    minute: text(value.minute, 'scene.minute'), score: text(value.score, 'scene.score'), insight: text(value.insight, 'scene.insight'),
    ...(Object.hasOwn(value, 'sourceUrl') ? { sourceUrl: text(value.sourceUrl, 'scene.sourceUrl') } : {}),
  };
}

function parseStep(raw: unknown, field: string, scene: Scenario, team: Team): Step {
  const value = object(raw, field, ['id', 'actorId', 'kind', 'target', 'targetId', 'start', 'end', 'after', 'condition', 'radius']);
  const actorId = playerId(value.actorId, `${field}.actorId`);
  if (!scene.players.some(p => p.id === actorId && p.team === team)) {
    fail(`${field}.actorId`, `must reference a player on ${team}`);
  }
  const kind = choice(value.kind, `${field}.kind`, PRIMITIVES);
  if (team === 'away' && (kind === 'carry' || kind === 'pass' || kind === 'shoot')) {
    fail(`${field}.kind`, 'the episode stops when home loses the ball; away must use move, press, mark or hold');
  }
  if (team === 'home' && (kind === 'press' || kind === 'mark')) {
    fail(`${field}.kind`, 'home must use move, carry, pass, shoot or hold');
  }
  const targetId = value.targetId === null ? null : playerId(value.targetId, `${field}.targetId`);
  if (kind === 'pass' || kind === 'mark') {
    const targetPlayer = scene.players.find(p => p.id === targetId);
    if (!targetPlayer || targetPlayer.id === actorId || (kind === 'pass') !== (targetPlayer.team === team)) {
      fail(`${field}.targetId`, kind === 'pass' ? 'must reference another teammate' : 'must reference an opponent');
    }
  } else if (targetId !== null) {
    fail(`${field}.targetId`, `must be null for ${kind}`);
  }
  const target = point(value.target, `${field}.target`);
  if (kind === 'shoot' && (target.x !== LENGTH || Math.abs(target.y - GOAL_Y) > GOAL_HALF + 1e-8)) {
    fail(`${field}.target`, `shoot must aim at the away goal (x=${LENGTH}, y=30.34–37.66)`);
  }
  const start = number(value.start, `${field}.start`, 0, MAX_SECONDS);
  const end = number(value.end, `${field}.end`, start, MAX_SECONDS);
  return {
    id: id(value.id, `${field}.id`), actorId, kind, target, targetId, start, end,
    after: value.after === null ? null : id(value.after, `${field}.after`),
    condition: choice(value.condition, `${field}.condition`, GUARDS),
    radius: number(value.radius, `${field}.radius`, 0, 20),
  };
}

export function validatePlan(raw: unknown, scene: Scenario, team: Team): TacticalPlan {
  return parsePlan(raw, 'plan', scene, team);
}

function parsePlan(raw: unknown, field: string, scene: Scenario, team: Team): TacticalPlan {
  const value = object(raw, field, ['id', 'title', 'summary', 'steps']);
  const steps = array(value.steps, `${field}.steps`, 1, 20).map((item, i) => parseStep(item, `${field}.steps[${i}]`, scene, team));
  const byId = new Map(steps.map(step => [step.id, step]));
  if (byId.size !== steps.length) fail(`${field}.steps`, 'step IDs must be unique within the plan');
  for (const step of steps) {
    const visited = new Set([step.id]);
    for (let dep = step.after; dep !== null;) {
      if (visited.has(dep)) fail(`${field}.steps`, `dependency cycle involving ${dep}`);
      visited.add(dep);
      const parent = byId.get(dep);
      if (!parent) fail(`${field}.steps`, `step ${step.id} has unknown after reference ${dep}`);
      if (parent.start > step.end) fail(`${field}.steps`, `step ${step.id} ends before its after reference ${dep} can start`);
      dep = parent.after;
    }
  }
  return { id: id(value.id, `${field}.id`), title: text(value.title, `${field}.title`),
    summary: text(value.summary, `${field}.summary`), steps };
}

export function parseSession(raw: unknown, minimumPlans: 1 | 2 = 2): AiSession {
  const value = object(raw, 'session', ['title', 'brief', 'facts', 'assumptions', 'limitations', 'objective', 'scene', 'plans', 'opponents']);
  const scene = parseScene(value.scene);
  const plans = array(value.plans, 'plans', minimumPlans, 5).map((item, i) => parsePlan(item, `plans[${i}]`, scene, 'home'));
  const opponents = array(value.opponents, 'opponents', 2, 4).map((item, i) => parsePlan(item, `opponents[${i}]`, scene, 'away'));
  const programs = [...plans, ...opponents];
  if (new Set(programs.map(plan => plan.id)).size !== programs.length) fail('plans and opponents', 'plan IDs must be unique');
  return {
    title: text(value.title, 'title'), brief: text(value.brief, 'brief'), facts: texts(value.facts, 'facts'),
    assumptions: texts(value.assumptions, 'assumptions'), limitations: texts(value.limitations, 'limitations'),
    objective: choice(value.objective, 'objective', ['chance', 'retain']), scene, plans, opponents,
  };
}

export function parseRevision(raw: unknown, scene: Scenario): AiRevision {
  const value = object(raw, 'revision', ['plan', 'changes', 'explanation']);
  return { plan: validatePlan(value.plan, scene, 'home'), changes: texts(value.changes, 'revision.changes', 1),
    explanation: text(value.explanation, 'revision.explanation') };
}
