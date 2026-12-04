// Thinking-mode policy, the one shared correction and the per-attempt log, through the real middleware. The provider is a stub installed at `fetch`.
// This proves request parameters and control flow. It says nothing about speed or tactical quality: those need the paid comparison (qa/latency-bench.test.ts).
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixture, plan, step } from '../src/ai/fixtures';
import { callModel, thinkingFields } from './deepseek';
import type { AttemptLog } from './attempts';
import { createAiMiddleware } from './plugin';
import { DEFAULT_POLICY, policyFromEnv, taskForRoute, TASK_KINDS, type ModePolicy } from './policy';
import { loadConfig } from './production';

afterEach(() => vi.unstubAllGlobals());

const ask = { prompt: 'Our #6 is pressed centrally and must decide quickly.' };
const USAGE = { prompt_tokens: 100, completion_tokens: 60, prompt_cache_hit_tokens: 20, completion_tokens_details: { reasoning_tokens: 30 } };
const completion = (content: string, finish_reason = 'stop', usage: object | null = USAGE) =>
  Response.json({ model: 'stub-flash', choices: [{ finish_reason, message: { content, reasoning_content: 'SECRET-REASONING' } }], ...(usage ? { usage } : {}) });
const bad = () => completion('{}');
const good = () => completion(JSON.stringify(fixture()));
const brokenSession = () => {
  const session = fixture();
  session.plans = [plan('broken', step('run', 2, 'carry', { target: { x: 80, y: 20 }, start: 0, end: 1 }),
    step('then-pass', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'run', start: 0, end: 9 })), session.plans[1]];
  return session;
};

function harness(modes?: ModePolicy) {
  const attempts: AttemptLog[] = [];
  const handler = createAiMiddleware('sk-mode-test', { modes, onAttempt: log => attempts.push(log) });
  async function post(route: string, body: unknown) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      method: 'POST', url: `/api/ai/${route}`, headers: { host: 'localhost:5173', 'content-type': 'application/json' },
    }) as unknown as IncomingMessage;
    let status = 0; let payload: unknown;
    const res = Object.assign(new EventEmitter(), { writeHead: (code: number) => { status = code; }, end: (value: string) => { payload = JSON.parse(value); } }) as unknown as ServerResponse;
    await handler(req, res, () => { throw new Error('Unexpected next()'); });
    return { status, payload: payload as Record<string, any> };
  }
  return { post, attempts };
}
const stub = (...responses: Response[]) => {
  const upstream = vi.fn<typeof fetch>();
  for (const next of responses) upstream.mockResolvedValueOnce(next);
  vi.stubGlobal('fetch', upstream);
  return upstream;
};
const sent = (upstream: ReturnType<typeof stub>, call: number) => JSON.parse(String(upstream.mock.calls[call][1]?.body));
const FAST = policyFromEnv({ MODEL_MODE_DEFAULT: 'fast' });

describe('policy table', () => {
  it('defaults every task to the original reasoning mode', () => {
    expect(Object.values(DEFAULT_POLICY).every(mode => mode === 'reasoning')).toBe(true);
    expect(policyFromEnv({})).toEqual(DEFAULT_POLICY);
    expect(TASK_KINDS).toHaveLength(8);
  });
  it('maps every model route to a task and nothing else', () => {
    expect(['/api/ai/generate', '/api/ai/revise', '/api/ai/coach/intake', '/api/ai/coach/discuss', '/api/ai/coach/brief', '/api/ai/coach/training',
      '/api/ai/coach/extract-observations', '/api/ai/coach/review-development'].map(taskForRoute).sort()).toEqual([...TASK_KINDS].sort());
    expect(taskForRoute('/api/ai/status')).toBeUndefined();
  });
  it('lets one task override the default and refuses an invalid value instead of guessing', () => {
    const policy = policyFromEnv({ MODEL_MODE_DEFAULT: 'reasoning', MODEL_MODE_BRIEF: 'fast' });
    expect(policy.brief).toBe('fast'); expect(policy.intake).toBe('reasoning'); expect(policy.training).toBe('reasoning');
    expect(() => policyFromEnv({ MODEL_MODE_INTAKE: 'turbo' })).toThrow('MODEL_MODE_INTAKE');
    expect(() => policyFromEnv({ MODEL_MODE_DEFAULT: 'FAST' })).toThrow('MODEL_MODE_DEFAULT');
  });
  it('is read by the production configuration, and an invalid value stops start-up', () => {
    const base = { DEEPSEEK_API_KEY: 'k', ALLOWED_ORIGINS: 'https://touchline.test', BASIC_AUTH_USER: 'u', BASIC_AUTH_PASSWORD: 'a-long-enough-password' };
    expect(loadConfig(base).modes).toEqual(DEFAULT_POLICY);
    expect(loadConfig({ ...base, MODEL_MODE_TRAINING: 'fast' }).modes.training).toBe('fast');
    expect(() => loadConfig({ ...base, MODEL_MODE_TRAINING: 'x' })).toThrow();
  });
});

describe('request parameters', () => {
  it('reasoning sends the original fields; fast sends thinking disabled and no effort', () => {
    expect(thinkingFields('reasoning')).toEqual({ thinking: { type: 'enabled' }, reasoning_effort: 'low' });
    expect(thinkingFields('fast')).toEqual({ thinking: { type: 'disabled' } });
  });
  it('the two modes send an identical request except for the thinking fields', async () => {
    const reasoning = stub(good()); await harness(DEFAULT_POLICY).post('generate', ask);
    const fast = stub(good()); await harness(FAST).post('generate', ask);
    const { thinking: t1, reasoning_effort: effort, ...rest1 } = sent(reasoning, 0);
    const { thinking: t2, reasoning_effort: noEffort, ...rest2 } = sent(fast, 0);
    expect(t1).toEqual({ type: 'enabled' }); expect(effort).toBe('low');
    expect(t2).toEqual({ type: 'disabled' }); expect(noEffort).toBeUndefined();
    expect(rest2).toEqual(rest1);                                              // same model, prompt, schema, output limit, JSON mode, unstreamed
    expect(rest1).toMatchObject({ model: 'deepseek-flash', max_tokens: 16384, stream: false, response_format: { type: 'json_object' } });
  });
  it('an unconfigured middleware uses the original reasoning request', async () => {
    const upstream = stub(good()); await harness().post('generate', ask);
    expect(sent(upstream, 0)).toMatchObject({ thinking: { type: 'enabled' }, reasoning_effort: 'low' });
  });
});

describe('one shared correction', () => {
  it('fast succeeds first time: one call, no correction', async () => {
    const upstream = stub(good()); const { post, attempts } = harness(FAST);
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ task: 'generate', attempt: 0, mode: 'fast', thinking: 'disabled', validated: true, receipt: 'usage' });
    expect(result.payload.meta.attempts).toEqual([expect.objectContaining({ mode: 'fast', finishReason: 'stop' })]);
  });
  it('fast fails validation, then the single correction runs in reasoning mode and succeeds', async () => {
    const upstream = stub(bad(), good()); const { post, attempts } = harness(FAST);
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(sent(upstream, 0).thinking).toEqual({ type: 'disabled' });
    expect(sent(upstream, 1)).toMatchObject({ thinking: { type: 'enabled' }, reasoning_effort: 'low' });
    expect(attempts.map(item => [item.attempt, item.mode, item.validated, item.correction])).toEqual([[0, 'fast', false, 'schema'], [1, 'reasoning', true, undefined]]);
    expect(result.payload.meta.attempts.map((item: { mode: string }) => item.mode)).toEqual(['fast', 'reasoning']);
    expect(result.payload.meta.usage.requests).toBe(2);
  });
  it('fast fails twice: the request fails after exactly two provider calls, never three', async () => {
    const upstream = stub(bad(), bad(), good()); const { post } = harness(FAST);
    const result = await post('generate', ask);
    expect(result.status).toBe(400);
    expect(upstream).toHaveBeenCalledTimes(2);
  });
  it('reasoning keeps the same single correction in the same mode', async () => {
    const upstream = stub(bad(), good()); await harness(DEFAULT_POLICY).post('generate', ask);
    expect([sent(upstream, 0).thinking, sent(upstream, 1).thinking]).toEqual([{ type: 'enabled' }, { type: 'enabled' }]);
  });
  it('a real clarification (session=null) is a valid result and triggers no correction in fast mode', async () => {
    const clarification = { message: 'Which player has the ball?', questions: ['Who has the ball?'], session: null, constraints: [], resources: null };
    const upstream = stub(completion(JSON.stringify(clarification))); const { post } = harness(FAST);
    const result = await post('coach/intake', { prompt: ask.prompt, purpose: 'match-preparation', conversation: [] });
    expect(result).toMatchObject({ status: 200, payload: { session: null } });
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it('a refusal by the provider-call gate before the correction leaves no further call', async () => {
    const upstream = stub(bad(), good());
    let admitted = 0;
    const handler = createAiMiddleware('sk-mode-test', { modes: FAST, beforeProviderCall: () => (admitted++ < 1 ? undefined : { status: 429, message: 'No more calls.' }) });
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(ask))]), { method: 'POST', url: '/api/ai/generate', headers: { host: 'localhost:5173', 'content-type': 'application/json' } }) as unknown as IncomingMessage;
    let status = 0;
    await handler(req, Object.assign(new EventEmitter(), { writeHead: (code: number) => { status = code; }, end: () => {} }) as unknown as ServerResponse, () => {});
    expect(status).toBe(429);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});

describe('correction reasons and the attempt log', () => {
  it('a reply cut off at the output limit is logged as truncated with its finish reason, and is still charged', async () => {
    stub(completion('{"plans":[', 'length'), good()); const { post, attempts } = harness(FAST);
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(attempts[0]).toMatchObject({ outcome: 'content-error', finishReason: 'length', correction: 'truncated', parsed: false, validated: false, receipt: 'usage', outputTokens: 60 });
    expect(result.payload.meta.attempts[0]).toMatchObject({ finishReason: 'length', correction: 'truncated' });
    expect(result.payload.meta.usage).toMatchObject({ inputTokens: 200, outputTokens: 120, requests: 2 });
  });
  it('invalid JSON text is categorised separately from a truncated reply', async () => {
    stub(completion('not json at all'), good()); const { post, attempts } = harness();
    await post('generate', ask);
    expect(attempts[0]).toMatchObject({ correction: 'invalid-json', finishReason: 'stop', parsed: false });
  });
  it('a schema failure and a proven execution defect are told apart, the latter naming plan and step', async () => {
    stub(bad(), completion(JSON.stringify(brokenSession())), good()); const first = harness();
    await first.post('generate', ask);
    expect(first.attempts[0].correction).toBe('schema');
    stub(completion(JSON.stringify(brokenSession())), good()); const second = harness();
    await second.post('generate', ask);
    expect(second.attempts[0]).toMatchObject({ correction: 'execution', parsed: true, locations: [{ planId: 'broken', stepId: 'run' }] });
  });
  it('records timings without inventing a first-token time, and carries no prompt, reply, reasoning text or key', async () => {
    stub(bad(), good()); const { post, attempts } = harness(FAST);
    await post('generate', ask);
    for (const item of attempts) {
      expect(item.providerMs).toBeGreaterThanOrEqual(0);
      expect(item.headersMs).toBeGreaterThanOrEqual(0);
      expect(item.bodyMs).toBeGreaterThanOrEqual(0);
      expect(item).not.toHaveProperty('firstTokenMs');
      const line = JSON.stringify(item);
      expect(line).not.toContain(ask.prompt); expect(line).not.toContain('SECRET-REASONING'); expect(line).not.toContain('sk-mode-test');
    }
    expect(new Set(attempts.map(item => item.requestId)).size).toBe(1);
  });
  it('a failed transport still produces a log line, and nothing is invented for the missing timings', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('socket hang up')));
    const { post, attempts } = harness(FAST);
    expect((await post('generate', ask)).status).toBe(400);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ outcome: 'network', validated: false, receipt: 'unreceipted' });
    expect(attempts[0].headersMs).toBeUndefined();
  });
  it('callModel reports the finish reason and outcome through its trace callback', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(completion('{"a":1}')));
    const traces: unknown[] = [];
    await callModel('k', {}, 'p', new AbortController().signal, { mode: 'fast', onTrace: t => traces.push(t) });
    expect(traces).toEqual([expect.objectContaining({ mode: 'fast', outcome: 'ok', finishReason: 'stop' })]);
  });
});
