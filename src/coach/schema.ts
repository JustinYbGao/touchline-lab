import { PLAN_SCHEMA, PRIMITIVES, SESSION_SCHEMA } from '../ai/schema.ts';

export const obj = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export const arr = (items: object, minItems = 0, maxItems = 20) => ({ type: 'array', items, minItems, maxItems });
export const str = { type: 'string', minLength: 1, maxLength: 4000 };
const id = { type: 'string', minLength: 1, maxLength: 80 };
const evidenceId = { type: 'string', minLength: 1, maxLength: 120 };
export const num = (minimum: number, maximum: number, integer = false) => ({ type: integer ? 'integer' : 'number', minimum, maximum });
export const oneOf = (values: readonly string[]) => ({ type: 'string', enum: values });
export const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const playerId = num(1, Number.MAX_SAFE_INTEGER, true);
const point = obj({ x: num(0, 105), y: num(0, 68) });
const texts = arr(str);
export const CONSTRAINT_SCHEMA = obj({
  kind: oneOf(['stay-behind-ball', 'avoid-action', 'fixed-start', 'note']),
  playerId: nullable(playerId), action: nullable(oneOf(PRIMITIVES)), x: nullable(num(0, 105)), y: nullable(num(0, 68)), text: str,
});
export const RESOURCES_SCHEMA = obj({ outfieldPlayers: num(2, 20, true), goalkeepers: num(0, 2, true), minutes: num(5, 90, true), area: str });
const coachSession = { ...SESSION_SCHEMA, properties: { ...SESSION_SCHEMA.properties, plans: arr(PLAN_SCHEMA, 1, 5) } };
export const INTAKE_SCHEMA = obj({ message: str, questions: arr(str, 0, 3), session: nullable(coachSession), constraints: arr(CONSTRAINT_SCHEMA), resources: nullable(RESOURCES_SCHEMA) });
const edits = arr(obj({ index: num(0, 29, true), text: str }), 0, 30);
export const UPDATE_SCHEMA = obj({
  kind: oneOf(['correction', 'what-if', 'explanation', 'clarification']), message: str, questions: arr(str, 0, 3),
  patch: nullable(obj({ players: arr(obj({ id: playerId, x: num(0, 105), y: num(0, 68) }), 0, 22),
    ball: nullable(point), focusId: nullable(playerId), facts: edits, addFacts: arr(str, 0, 30), assumptions: edits, addAssumptions: arr(str, 0, 30),
    plans: arr(PLAN_SCHEMA, 0, 5), opponents: arr(PLAN_SCHEMA, 0, 4), constraints: nullable(arr(CONSTRAINT_SCHEMA)) })),
});
export const BRIEF_SCHEMA = obj({
  headline: str, verdict: oneOf(['recommendation', 'conditional', 'insufficient-evidence']), summary: str,
  recommendations: arr(obj({ planId: id, instruction: str, when: arr(str, 1, 8), watchFor: arr(str, 1, 8), avoidWhen: texts,
    tradeoff: str, fallbackPlanId: nullable(id), evidenceIds: arr(evidenceId, 1, 8) }), 0, 5), questions: texts,
});
export const TRAINING_SCHEMA = obj({ title: str, objective: str,
  setup: obj({ area: str, equipment: texts, ball: point,
    players: arr(obj({ playerId, group: oneOf(['attack', 'defence', 'neutral', 'goalkeeper']), role: str, x: num(0, 105), y: num(0, 68) }), 2, 22) }),
  blocks: arr(obj({ title: str, minutes: num(1, 90, true), organization: str, instructions: arr(str, 1, 12),
    coachCues: arr(str, 1, 8), endCondition: str, reset: str }), 1, 8),
  variations: arr(obj({ title: str, change: str, playerQuestion: str, coachObservation: str, evidenceIds: arr(evidenceId, 1, 8) }), 1, 5),
  observations: arr(obj({ category: oneOf(['observation', 'decision', 'execution']), prompt: str }), 3, 12),
});

// The model and saved files share these bounded, closed JSON shapes.
type Shape = { type?: string; anyOf?: Shape[]; enum?: unknown[]; properties?: Record<string, Shape>; required?: string[];
  additionalProperties?: boolean; items?: Shape; minItems?: number; maxItems?: number; minLength?: number; maxLength?: number; minimum?: number; maximum?: number };
export function validateShape(value: unknown, schema: object, path = 'response'): void {
  const s = schema as Shape;
  if (s.anyOf) {
    if (s.anyOf.length === 2 && s.anyOf.some(candidate => candidate.type === 'null')) {
      if (value === null) return;
      validateShape(value, s.anyOf.find(candidate => candidate.type !== 'null')!, path);
      return;
    }
    if (s.anyOf.some(candidate => { try { validateShape(value, candidate, path); return true; } catch { return false; } })) return;
    throw new Error(`${path}: does not match the permitted shape`);
  }
  const fail = (reason: string): never => { throw new Error(`${path}: ${reason}`); };
  if (s.enum && !s.enum.includes(value)) fail('invalid value');
  if (s.type === 'null') { if (value !== null) fail('expected null'); return; }
  if (s.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('expected an object');
    const record = value as Record<string, unknown>;
    for (const key of s.required ?? []) if (!Object.hasOwn(record, key)) fail(`missing ${key}`);
    for (const key of Object.keys(record)) {
      if (!Object.hasOwn(s.properties ?? {}, key)) { if (s.additionalProperties === false) fail(`unexpected ${key}`); }
      else validateShape(record[key], s.properties![key], `${path}.${key}`);
    }
  } else if (s.type === 'array') {
    if (!Array.isArray(value)) fail('expected an array');
    const values = value as unknown[];
    if (values.length < (s.minItems ?? 0) || values.length > (s.maxItems ?? Infinity)) fail('wrong number of items');
    values.forEach((item, i) => validateShape(item, s.items!, `${path}[${i}]`));
  } else if (s.type === 'string') {
    if (typeof value !== 'string' || !value.trim() || value.length < (s.minLength ?? 0) || value.length > (s.maxLength ?? Infinity)) fail('invalid text');
  } else if (s.type === 'number' || s.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value) || (s.type === 'integer' && !Number.isSafeInteger(value)) || value < (s.minimum ?? -Infinity) || value > (s.maximum ?? Infinity)) fail('number outside allowed range');
  }
}
