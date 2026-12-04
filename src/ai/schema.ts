// Keep the wire schema and runtime ranges in one place. Player velocities are
// required for model output; the parser also permits their omission in saved data.
export const LENGTH = 105;
export const WIDTH = 68;
export const GOAL_Y = WIDTH / 2;
export const GOAL_HALF = 3.66;
export const MAX_SECONDS = 10;
export const ROLES = ['GK', 'CB', 'FB', 'CM', 'W', 'ST'] as const;
export const PRIMITIVES = ['move', 'carry', 'pass', 'shoot', 'press', 'mark', 'hold'] as const;
export const GUARDS = ['always', 'opponent_near', 'opponent_far', 'lane_open', 'lane_blocked'] as const;
const object = <T extends Record<string, object>>(properties: T) =>
  ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const array = (items: object, minItems: number, maxItems: number) => ({ type: 'array', items, minItems, maxItems });
const str = { type: 'string', minLength: 1, maxLength: 4000 };
const id = { type: 'string', minLength: 1, maxLength: 80 };
const integer = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const number = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });
const stringEnum = (values: readonly string[]) => ({ type: 'string', enum: values });
const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const coordinates = { x: number(0, LENGTH), y: number(0, WIDTH) };
const point = object(coordinates);
const playerId = integer(1, Number.MAX_SAFE_INTEGER);
const player = object({
  id: playerId, number: integer(1, 99), team: stringEnum(['home', 'away']), role: stringEnum(ROLES),
  ...coordinates, vx: number(-12, 12), vy: number(-12, 12),
});
const scene = object({
  id, title: str, subtitle: str, description: str, source: stringEnum(['synthetic']), sourceLabel: str,
  players: array(player, 22, 22), ball: point, focusId: playerId, minute: str, score: str, insight: str,
});
const step = object({
  id, actorId: playerId, kind: stringEnum(PRIMITIVES), target: point, targetId: nullable(playerId),
  start: number(0, MAX_SECONDS), end: number(0, MAX_SECONDS), after: nullable(id),
  condition: stringEnum(GUARDS), radius: number(0, 20),
});
const plan = object({ id, title: str, summary: str, steps: array(step, 1, 20) });
export const PLAN_SCHEMA = plan;

export const SESSION_SCHEMA = object({
  title: str, brief: str, facts: array(str, 0, 30), assumptions: array(str, 0, 30), limitations: array(str, 0, 30),
  objective: stringEnum(['chance', 'retain']), scene, plans: array(plan, 2, 5), opponents: array(plan, 2, 4),
});

export const REVISION_SCHEMA = object({ plan, changes: array(str, 1, 30), explanation: str });
