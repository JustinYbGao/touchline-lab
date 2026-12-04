import type { ModelUsage } from '../src/ai/contracts';
import type { ThinkingMode } from './policy.ts';

export const MODEL = 'deepseek-flash';
export const PROVIDER = 'DeepSeek API';
const missingKey = 'Set DEEPSEEK_API_KEY in the server .env.local file and restart.';
const invalidContent = 'The model did not return a valid, complete JSON plan.';

/**
 * `unreceipted` is present when a completion was received (or sent) without a usable token receipt, so the provider
 * may have billed it but we cannot say how much. `requestBytes` bounds the input tokens (a token is at least one byte).
 */
export interface Unreceipted { requestBytes: number }
export const MAX_OUTPUT_TOKENS = 16384;

/** A provider call that failed. `unreceipted` is set only when the request was sent, so it may have been billed. */
export class ModelCallError extends Error {
  constructor(message: string, readonly unreceipted?: Unreceipted, readonly reason?: 'timeout' | 'cancelled' | 'network' | 'http-error', readonly httpStatus?: number) { super(message); }
}

/** Why a completion could not be used before any application validation. Finite, and never contains model text. */
export type ContentFailure = 'truncated' | 'invalid-envelope' | 'invalid-json' | 'not-an-object' | 'unexpected-finish';

/**
 * What one provider request measured. Times come from this process: `headersMs` is until the HTTP response head arrived (not a first answer token,
 * because the request is not streamed) and `bodyMs` the rest of the body. A value is absent when it was not observed.
 */
export interface CallTrace {
  mode: ThinkingMode;
  outcome: 'ok' | 'content-error' | 'http-error' | 'timeout' | 'cancelled' | 'network';
  httpStatus?: number;
  finishReason?: string;
  contentFailure?: ContentFailure;
  headersMs?: number;
  bodyMs?: number;
  totalMs: number;
}

/** Request fields that select the thinking mode. Fast sends `disabled` and no effort; reasoning is the original request. */
export const thinkingFields = (mode: ThinkingMode) => mode === 'fast'
  ? { thinking: { type: 'disabled' } } : { thinking: { type: 'enabled' }, reasoning_effort: 'low' };

type ModelResponse = { usage?: ModelUsage; unreceipted?: Unreceipted } & (
  { output: unknown; model: string } | { contentError: string }
);
interface Completion {
  model?: unknown;
  choices?: { finish_reason?: unknown; message?: { content?: unknown } }[];
  usage?: {
    prompt_tokens?: unknown; completion_tokens?: unknown; prompt_cache_hit_tokens?: unknown;
    completion_tokens_details?: { reasoning_tokens?: unknown };
  };
}

function httpError(status: number): string {
  if (status === 401 || status === 403) return 'DeepSeek rejected the API key. Check the server configuration.';
  if (status === 402) return 'Insufficient DeepSeek account balance. Check your balance.';
  if (status === 429) return 'DeepSeek rate limit reached. Please try again later.';
  if (status >= 500) return 'The DeepSeek service is temporarily unavailable. Please try again later.';
  return 'DeepSeek rejected the request. Check the configuration and try again.';
}

async function request(key: string, body?: string, caller?: AbortSignal) {
  const completion = body !== undefined;
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const cancelled = () => new ModelCallError('Model generation cancelled.');
  if (caller?.aborted) throw cancelled();
  let sent = false;
  const lost = () => completion && sent ? { requestBytes: Buffer.byteLength(body) } : undefined;
  caller?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, completion ? 180000 : 8000);
  const began = Date.now();
  try {
    sent = true;
    const response = await fetch(
      completion ? 'https://api.deepseek.com/chat/completions' : 'https://api.deepseek.com/models',
      {
        method: completion ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${key}`, ...(completion ? { 'Content-Type': 'application/json' } : {}) },
        body, redirect: 'error', signal: abort.signal,
      },
    );
    const headersMs = Date.now() - began;
    let content = '';
    if (response.ok && completion) content = await response.text();
    else await response.body?.cancel();
    abort.signal.throwIfAborted();
    return { ok: response.ok, status: response.status, content, headersMs, bodyMs: Date.now() - began - headersMs };
  } catch {
    if (caller?.aborted) throw new ModelCallError('Model generation cancelled.', lost(), 'cancelled');
    if (abort.signal.aborted) throw new ModelCallError(completion
      ? 'Model generation exceeded three minutes and was stopped. Try a shorter description.'
      : 'The connection to DeepSeek timed out. Please try again later.', lost(), 'timeout');
    throw new ModelCallError('Could not connect to DeepSeek. Check your network and try again.', lost(), 'network');
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', cancel);
  }
}

function tokenCount(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0;
}

/**
 * Input and output counts are the billable receipt. The cached-input and reasoning breakdowns are optional detail:
 * when the provider omits one it is recorded as 0, which can only overstate the cost (cached input is cheaper).
 * Without both billable counts there is no receipt.
 */
function reportedUsage(usage: Completion['usage']): ModelUsage | undefined {
  const inputTokens = usage?.prompt_tokens;
  const outputTokens = usage?.completion_tokens;
  if (!tokenCount(inputTokens) || !tokenCount(outputTokens)) return;
  const cached = usage?.prompt_cache_hit_tokens;
  const reasoning = usage?.completion_tokens_details?.reasoning_tokens;
  return { inputTokens, outputTokens, cachedInputTokens: tokenCount(cached) ? Math.min(cached, inputTokens) : 0,
    reasoningTokens: tokenCount(reasoning) ? Math.min(reasoning, outputTokens) : 0, requests: 1 };
}

export async function modelStatus(key: string | undefined, signal?: AbortSignal) {
  const status = (ready: boolean, message: string) => ({ ready, provider: PROVIDER, model: MODEL, message });
  if (!key) return status(false, missingKey);
  try {
    const response = await request(key, undefined, signal);
    return response.ok ? status(true, 'Generate plans live with the DeepSeek API.') : status(false, httpError(response.status));
  } catch (error) {
    return status(false, (error as Error).message);
  }
}

/** The exact JSON sent to the provider. Exported so a budget gate can measure the real request before it is sent. */
export function requestBody(schema: object, prompt: string, mode: ThinkingMode): string {
  return JSON.stringify({
    model: MODEL,
    messages: [
      { role: 'system', content: 'Return only a JSON object conforming to this schema: ' + JSON.stringify(schema) },
      { role: 'user', content: prompt },
    ],
    response_format: { type: 'json_object' },
    ...thinkingFields(mode), max_tokens: MAX_OUTPUT_TOKENS, stream: false,
  });
}

/** What a gate can know before a request is sent. A token is at least one byte, so `requestBytes` bounds the input tokens from above. */
export interface ProviderRequestInfo { requestBytes: number; maxOutputTokens: number }
export const requestInfo = (schema: object, prompt: string, mode: ThinkingMode): ProviderRequestInfo =>
  ({ requestBytes: Buffer.byteLength(requestBody(schema, prompt, mode)), maxOutputTokens: MAX_OUTPUT_TOKENS });

export async function callModel(
  key: string | undefined, schema: object, prompt: string, signal: AbortSignal,
  options: { mode?: ThinkingMode; onTrace?: (trace: CallTrace) => void } = {},
): Promise<ModelResponse> {
  if (!key) throw new Error(missingKey);
  const mode = options.mode ?? 'reasoning';
  const began = Date.now();
  const trace = (partial: Omit<CallTrace, 'mode' | 'totalMs'>) => options.onTrace?.({ mode, totalMs: Date.now() - began, ...partial });
  const body = requestBody(schema, prompt, mode);
  let response: Awaited<ReturnType<typeof request>>;
  try { response = await request(key, body, signal); }
  catch (error) {
    if (error instanceof ModelCallError) trace({ outcome: error.reason ?? 'network' });
    throw error;
  }
  if (!response.ok) {                                                                // a refused request is not billed
    trace({ outcome: 'http-error', httpStatus: response.status, headersMs: response.headersMs, bodyMs: response.bodyMs });
    throw new ModelCallError(httpError(response.status), undefined, 'http-error', response.status);
  }
  const unreceipted: Unreceipted = { requestBytes: Buffer.byteLength(body) };
  const timing = { httpStatus: response.status, headersMs: response.headersMs, bodyMs: response.bodyMs };
  const bad = (contentFailure: ContentFailure, usage?: ModelUsage, finishReason?: string): ModelResponse => {
    trace({ outcome: 'content-error', contentFailure, ...(finishReason ? { finishReason } : {}), ...timing });
    return { contentError: invalidContent, ...(usage ? { usage } : { unreceipted }) };
  };
  let envelope: Completion | null;
  try { envelope = JSON.parse(response.content); }
  catch { return bad('invalid-envelope'); }
  const usage = reportedUsage(envelope?.usage);
  const choice = envelope?.choices?.[0];
  const model = envelope?.model;
  const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : undefined;
  if (finishReason === 'length') return bad('truncated', usage, finishReason);
  if (finishReason === 'stop' && typeof model === 'string' && model.trim() && typeof choice?.message?.content === 'string') {
    let output: unknown;
    try { output = JSON.parse(choice.message.content); } catch { return bad('invalid-json', usage, finishReason); }
    if (output && typeof output === 'object' && !Array.isArray(output)) {
      trace({ outcome: 'ok', finishReason, ...timing });
      return { output, model, usage, ...(usage ? {} : { unreceipted }) };
    }
    return bad('not-an-object', usage, finishReason);
  }
  return bad('unexpected-finish', usage, finishReason);
}
