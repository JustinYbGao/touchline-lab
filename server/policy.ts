/**
 * Which provider thinking mode each model task uses. One small table, not a provider framework: the model stays `deepseek-flash`.
 *
 * - `reasoning`: the original request, `thinking: enabled` with `reasoning_effort: low`.
 * - `fast`: `thinking: disabled`. The effort field is omitted, because it only controls thinking.
 *
 * The default is `reasoning` for every task. A task is switched only by configuration, after a quality comparison for that task
 * (docs/evidence/kiro/). A fast first attempt that fails validation is corrected in `reasoning` mode, using the task's single correction.
 */
export const TASK_KINDS = ['generate', 'intake', 'discuss', 'revise', 'brief', 'training', 'extract-observations', 'review-development'] as const;
export type TaskKind = typeof TASK_KINDS[number];
export type ThinkingMode = 'reasoning' | 'fast';
export type ModePolicy = Record<TaskKind, ThinkingMode>;

export const DEFAULT_POLICY: ModePolicy = Object.freeze({
  generate: 'reasoning', intake: 'reasoning', discuss: 'reasoning', revise: 'reasoning', brief: 'reasoning', training: 'reasoning',
  'extract-observations': 'reasoning', 'review-development': 'reasoning',
});

const ROUTES: Record<string, TaskKind> = {
  '/api/ai/generate': 'generate', '/api/ai/revise': 'revise', '/api/ai/coach/intake': 'intake', '/api/ai/coach/discuss': 'discuss',
  '/api/ai/coach/brief': 'brief', '/api/ai/coach/training': 'training',
  '/api/ai/coach/extract-observations': 'extract-observations', '/api/ai/coach/review-development': 'review-development',
};
export const taskForRoute = (route: string): TaskKind | undefined => ROUTES[route];

const envName = (kind: TaskKind) => 'MODEL_MODE_' + kind.toUpperCase().replace(/-/g, '_');
const parseMode = (name: string, value: string | undefined): ThinkingMode | undefined => {
  if (value === undefined || value.trim() === '') return undefined;
  if (value === 'fast' || value === 'reasoning') return value;
  throw new Error(`${name} must be "fast" or "reasoning".`);
};

/**
 * `MODEL_MODE_DEFAULT` sets every task; `MODEL_MODE_<TASK>` (for example `MODEL_MODE_BRIEF`) overrides one. An invalid value refuses to start
 * rather than silently using a different mode.
 */
export function policyFromEnv(env: Record<string, string | undefined>): ModePolicy {
  const base = parseMode('MODEL_MODE_DEFAULT', env.MODEL_MODE_DEFAULT) ?? 'reasoning';
  return Object.fromEntries(TASK_KINDS.map(kind => [kind, parseMode(envName(kind), env[envName(kind)]) ?? base])) as ModePolicy;
}
