import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { parseRevision, parseSession } from '../src/ai/validation.ts';
import { REVISION_SCHEMA, SESSION_SCHEMA } from '../src/ai/schema.ts';
import { simulatePlan } from '../src/ai/simulation.ts';
import { analyzeSession } from '../src/ai/experiment.ts';
import type { AiSession, ModelAttempt, ModelMeta, ModelUsage, SampleCondition, TacticalPlan } from '../src/ai/contracts';
import type { CoachConstraint } from '../src/coach/contracts';
import { planConstraintViolations } from '../src/coach/constraints.ts';
import { validateConstraints } from '../src/coach/validation.ts';
import { callModel, ModelCallError, modelStatus, PROVIDER, requestInfo, type CallTrace, type ProviderRequestInfo } from './deepseek.ts';
import { classifyFailure, type AttemptLog } from './attempts.ts';
import { DEFAULT_POLICY, policyFromEnv, taskForRoute, type ModePolicy, type ThinkingMode } from './policy.ts';
import type { Receipt } from './limits.ts';
import { generationPrompt, revisionPrompt } from './prompts.ts';
import { validateCondition, validateLocalRequest, validatePrompt } from './requests.ts';
import { handleCoachTask } from './coach.ts';
import { planFingerprint, planStructure } from '../src/ai/program.ts';
import { assertExecutable, ExecutionError } from '../src/ai/diagnostics.ts';
export { planFingerprint } from '../src/ai/program.ts';

function send(res: ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('The request must use JSON.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > 524288) throw new Error('The scenario is too large. Shorten the description or generate it again.');
    chunks.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('The request is not valid JSON.'); }
}

export function buildRevisionEvidence(session: AiSession, planId: string, condition: SampleCondition) {
  const plan = session.plans.find(item => item.id === planId);
  if (!plan) throw new Error('Could not find the plan to revise.');
  const results = session.plans.map(candidate => ({ planId: candidate.id, title: candidate.title,
    trace: simulatePlan(session, candidate, condition, candidate.id === planId) }));
  const selected = results.find(item => item.planId === planId)!.trace;
  const batch = analyzeSession(session);
  const successful = batch.conditions.map(sample => ({ condition: sample, trace: simulatePlan(session, plan, sample, false) }))
    .filter(item => !item.trace.turnover && ['shot', 'retained'].includes(item.trace.outcome))
    .sort((a, b) => b.trace.utility - a.trace.utility);
  const baseline = successful.find(item => item.condition.opponentId === condition.opponentId) ?? successful[0];
  const deteriorated = baseline && baseline.trace.utility - selected.utility >= .12;
  const outperformed = results.some(item => !item.trace.turnover && ['shot', 'retained'].includes(item.trace.outcome)
    && item.trace.utility - selected.utility >= .12);
  if (!deteriorated && !outperformed) {
    throw new Error('These conditions do not show a clear failure or a better alternative. Find a counterexample first.');
  }
  return { plan, evidence: {
    objective: session.objective, condition,
    baseline: baseline ? { condition: baseline.condition, outcome: baseline.trace.outcome, utility: baseline.trace.utility } : null,
    comparisons: results.map(item => ({ planId: item.planId, title: item.title, outcome: item.trace.outcome,
      quality: item.trace.quality, utility: item.trace.utility, turnover: item.trace.turnover, duration: item.trace.duration })),
    events: selected.events,
    frames: selected.frames.filter((_, index) => index % 10 === 0 || index === selected.frames.length - 1).map(frame => ({
      time: frame.time, ball: frame.ball, ownerId: frame.ownerId,
      players: frame.players.map(p => ({ id: p.id, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
    })),
  } };
}

/**
 * Rejects a revised plan that breaks a typed coach constraint. Static constraints are checked on the program;
 * stay-behind-ball is checked on simulated traces for the failing condition and the shared condition pool.
 */
export function assertRevisionHonorsConstraints(session: AiSession, revised: TacticalPlan, constraints: CoachConstraint[], condition: SampleCondition) {
  if (!constraints.length) return;
  const candidate = { ...session, plans: [...session.plans, revised] };
  const pool = constraints.some(c => c.kind === 'stay-behind-ball') ? analyzeSession(session).conditions : [];
  const violations = planConstraintViolations(candidate, revised, constraints, [condition, ...pool]);
  if (violations.length) throw new Error(`The revised plan violates a coach constraint: ${violations.map(v => v.constraint).join('; ')}. Keep every coach constraint.`);
}

function sumUsage(first: ModelUsage | undefined, second: ModelUsage | undefined): ModelUsage | undefined {
  if (!first || !second) return;
  return {
    inputTokens: first.inputTokens + second.inputTokens,
    outputTokens: first.outputTokens + second.outputTokens,
    cachedInputTokens: first.cachedInputTokens + second.cachedInputTokens,
    reasoningTokens: first.reasoningTokens + second.reasoningTokens,
    requests: first.requests + second.requests,
  };
}

/** A refusal to start model work, answered with this status. */
export interface ModelRefusal { status: number; message: string; retryAfter?: number }

export interface AiMiddlewareOptions {
  /** Throws to refuse a request before anything else happens. The default accepts local requests only (dev and preview). */
  validateRequest?: (req: IncomingMessage) => void;
  /**
   * Request throttle. Runs once per POST to a model endpoint (never for the status check), before the busy check and before the body is read,
   * so it counts requests that never reach the provider. Return a refusal to answer with that status.
   */
  beforeModelTask?: (req: IncomingMessage) => ModelRefusal | undefined;
  /**
   * Gate for paid work. Runs before EVERY provider request: the first attempt and the one correction attempt. Admission counts the call.
   * A refusal stops further provider work; usage already recorded stays recorded and the caller's case is untouched.
   */
  beforeProviderCall?: (request: ProviderRequestInfo) => ModelRefusal | undefined;
  /**
   * Called when a request the gate admitted turned out not to be billable: the provider refused it with an HTTP error, or it was cancelled before it
   * was sent. A gate that reserved budget for it can release the reservation.
   */
  onProviderNotCharged?: () => void;
  /** Called exactly once for each provider request that was sent: with the provider's token receipt, or flagged when there is none. */
  onProviderReceipt?: (receipt: Receipt) => void;
  /** Thinking mode per task. The first attempt uses it; the one correction always uses `reasoning`. Defaults to `reasoning` for every task. */
  modes?: ModePolicy;
  /** Called once per provider attempt, after the attempt's validation. See `AttemptLog` for what it may contain. */
  onAttempt?: (log: AttemptLog) => void;
}

/** Thrown inside a model task when the provider-call gate refuses; answered as 429 and never retried. */
class BudgetRefusal extends Error { constructor(readonly refusal: ModelRefusal) { super(refusal.message); } }

const defaultValidateRequest = (req: IncomingMessage) =>
  validateLocalRequest(req.headers.host, req.headers.origin, typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined);

export function createAiMiddleware(apiKey: string | undefined, options: AiMiddlewareOptions = {}) {
  let active = false;
  let statusCache: { at: number; value: Awaited<ReturnType<typeof modelStatus>> } | undefined;
  const middleware = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const route = req.url?.split('?')[0];
    if (!route?.startsWith('/api/ai/')) { next(); return; }
    try { (options.validateRequest ?? defaultValidateRequest)(req); }
    catch (error) { send(res, 403, { error: (error as Error).message }); return; }
    if (route === '/api/ai/status' && req.method === 'GET') {
      if (!statusCache || Date.now() - statusCache.at > 15000) {
        const abort = new AbortController();
        const disconnected = () => abort.abort();
        res.once('close', disconnected);
        try {
          const value = await modelStatus(apiKey, abort.signal);
          if (abort.signal.aborted) return;
          statusCache = { at: Date.now(), value };
        } finally { res.removeListener('close', disconnected); }
      }
      send(res, 200, statusCache.value); return;
    }
    if (!['/api/ai/generate', '/api/ai/revise', '/api/ai/coach/intake', '/api/ai/coach/discuss', '/api/ai/coach/brief', '/api/ai/coach/training', '/api/ai/coach/extract-observations', '/api/ai/coach/review-development'].includes(route) || req.method !== 'POST') {
      send(res, 404, { error: 'Unknown AI endpoint.' }); return;
    }
    const throttled = options.beforeModelTask?.(req);
    if (throttled) { send(res, throttled.status, { error: throttled.message }, throttled.retryAfter ? { 'retry-after': String(throttled.retryAfter) } : {}); return; }
    if (active) { send(res, 409, { error: 'Another model task is still running. Please try again later.' }); return; }
    active = true;
    const abort = new AbortController();
    const disconnected = () => { if (!res.writableEnded) abort.abort(); };
    res.on('close', disconnected);
    const started = Date.now();
    const task = taskForRoute(route)!;
    const requestId = randomUUID();
    const run = async <T>(schema: object, prompt: (correction?: string) => string, validate: (value: unknown) => T, failure: string) => {
      let correction: string | undefined;
      let firstUsage: ModelUsage | undefined;
      const attempts: ModelAttempt[] = [];
      for (let attempt = 0; ; attempt++) {
        // One shared correction: after a failed first attempt (fast or not) the second attempt always uses the original reasoning mode.
        const mode: ThinkingMode = attempt === 0 ? (options.modes ?? DEFAULT_POLICY)[task] : 'reasoning';
        const text = prompt(correction);
        const refusal = options.beforeProviderCall?.(requestInfo(schema, text, mode));
        if (refusal) {
          throw new BudgetRefusal(attempt === 0 ? refusal
            : { ...refusal, message: `${refusal.message} The first model answer needed a correction, so nothing was changed in your case. Try again later.` });
        }
        let trace: CallTrace | undefined;
        const log = (extra: Pick<AttemptLog, 'parsed' | 'validated' | 'receipt'> & Partial<AttemptLog>) => options.onAttempt?.({
          event: 'model-attempt', at: new Date().toISOString(), requestId, task, attempt, model: 'deepseek-flash', mode,
          thinking: mode === 'fast' ? 'disabled' : 'enabled', ...(mode === 'fast' ? {} : { effort: 'low' as const }),
          outcome: trace?.outcome ?? 'network', providerMs: trace?.totalMs ?? 0,
          ...(trace?.httpStatus !== undefined ? { httpStatus: trace.httpStatus } : {}), ...(trace?.finishReason ? { finishReason: trace.finishReason } : {}),
          ...(trace?.headersMs !== undefined ? { headersMs: trace.headersMs } : {}), ...(trace?.bodyMs !== undefined ? { bodyMs: trace.bodyMs } : {}), ...extra });
        let response: Awaited<ReturnType<typeof callModel>>;
        try { response = await callModel(apiKey, schema, text, abort.signal, { mode, onTrace: t => { trace = t; } }); }
        catch (error) {
          // A request that was sent but never answered (timeout, cancellation, network loss) may have been billed: flag it.
          if (error instanceof ModelCallError && error.unreceipted) options.onProviderReceipt?.({ unreceipted: error.unreceipted });
          else options.onProviderNotCharged?.();
          log({ parsed: false, validated: false, receipt: error instanceof ModelCallError && error.unreceipted ? 'unreceipted' : 'none' });
          throw error;
        }
        // Charge this response now, once, before application validation can discard it.
        options.onProviderReceipt?.(response.usage ? { usage: response.usage } : { unreceipted: response.unreceipted! });
        const tokens = response.usage ? { inputTokens: response.usage.inputTokens, outputTokens: response.usage.outputTokens, reasoningTokens: response.usage.reasoningTokens } : {};
        const receipt = response.usage ? 'usage' as const : 'unreceipted' as const;
        const validating = Date.now();
        try {
          if ('contentError' in response) throw new Error(response.contentError);
          const result = validate(response.output);
          log({ parsed: true, validated: true, receipt, validationMs: Date.now() - validating, ...tokens });
          attempts.push({ mode, ms: trace?.totalMs ?? 0, ...(trace?.finishReason ? { finishReason: trace.finishReason } : {}) });
          // Response metadata: a total is stated only when every attempt reported usage.
          const usage = attempt === 0 ? response.usage : sumUsage(firstUsage, response.usage);
          const meta: ModelMeta = { provider: PROVIDER, model: response.model, generatedAt: new Date().toISOString(),
            elapsedMs: Date.now() - started, requestId, ...(usage ? { usage } : {}), attempts };
          return { result, meta };
        } catch (error) {
          const reason = classifyFailure(error, trace);
          log({ parsed: !('contentError' in response), validated: false, receipt, validationMs: Date.now() - validating, correction: reason, ...tokens,
            ...(error instanceof ExecutionError ? { locations: error.locations.slice(0, 10) } : {}) });
          attempts.push({ mode, ms: trace?.totalMs ?? 0, ...(trace?.finishReason ? { finishReason: trace.finishReason } : {}), correction: reason });
          correction = (error as Error).message;
          if (attempt === 1) throw new Error(`${failure}：${correction}`);
          firstUsage = response.usage;
        }
      }
    };
    try {
      const body = await readBody(req);
      if (route.startsWith('/api/ai/coach/')) {
        send(res, 200, await handleCoachTask(route, body, run, abort.signal));
      } else if (route === '/api/ai/generate') {
        const prompt = validatePrompt(body);
        const { result: session, meta } = await run(SESSION_SCHEMA, correction => generationPrompt(prompt, correction),
          raw => { const parsed = parseSession(raw); assertExecutable(parsed, parsed.plans); return parsed; }, 'The model plan failed execution validation');
        send(res, 200, { session, meta });
      } else {
        const input = body as { session?: unknown; planId?: unknown; condition?: unknown; constraints?: unknown };
        const session = parseSession(input.session, 1);
        if (typeof input.planId !== 'string') throw new Error('The plan to revise is missing.');
        const condition = validateCondition(input.condition, session.opponents.map(item => item.id));
        // Typed coach constraints travel with the request; an omitted field means none were recorded.
        const constraints = validateConstraints(input.constraints ?? [], session);
        const { plan, evidence } = buildRevisionEvidence(session, input.planId, condition);
        const { result: revision, meta } = await run(REVISION_SCHEMA,
          correction => revisionPrompt(session, plan, condition, evidence, correction, constraints), raw => {
            const revision = parseRevision(raw, session.scene);
            if ([...session.plans, ...session.opponents].some(item => item.id === revision.plan.id)) throw new Error('The revised plan must have a new ID.');
            if (planFingerprint(plan) === planFingerprint(revision.plan)) throw new Error('A revision must change the actions, not just the title or step names.');
            const repeated = session.plans.find(item => item.id !== plan.id && planStructure(item) === planStructure(revision.plan));
            if (repeated) throw new Error(`A revision must differ from every other existing option, not only from the plan being revised. This one repeats the actions of "${repeated.title}" with different timing.`);
            assertRevisionHonorsConstraints(session, revision.plan, constraints, condition);
            assertExecutable(session, [revision.plan]);
            return revision;
          }, 'The revised plan failed validation');
        send(res, 200, { revision, meta });
      }
    } catch (error) {
      if (error instanceof BudgetRefusal) send(res, error.refusal.status, { error: error.message }, error.refusal.retryAfter ? { 'retry-after': String(error.refusal.retryAfter) } : {});
      else send(res, 400, { error: error instanceof Error ? error.message : 'The model task did not finish. Please try again.' });
    }
    finally { active = false; res.removeListener('close', disconnected); }
  };
  return middleware;
}

/** `modes` comes from `loadServerSettings` (file plus shell). Without it the shell environment alone is read. */
export function aiPlugin(apiKey: string | undefined, modes: ModePolicy = policyFromEnv(process.env)): Plugin {
  const middleware = createAiMiddleware(apiKey, { modes });
  return { name: 'touchline-local-ai', configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); } };
}
