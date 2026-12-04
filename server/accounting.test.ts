// Provider-use accounting through the real middleware wiring (createModelHandler). The provider is a test-only stub installed at `fetch`;
// no socket is opened and no live key is used. "Token" figures are what the stub's usage records report.
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixture } from '../src/ai/fixtures';
import { MAX_OUTPUT_TOKENS } from './deepseek';
import { UsageLimits, type LimitOptions } from './limits';
import { createModelHandler, loadConfig } from './production';

const ORIGIN = 'https://touchline.test';
const config = loadConfig({ DEEPSEEK_API_KEY: 'sk-accounting-test', ALLOWED_ORIGINS: ORIGIN, BASIC_AUTH_USER: 'coach', BASIC_AUTH_PASSWORD: 'a-long-enough-password' });
const ask = { prompt: 'Our #6 is pressed centrally and must decide quickly.' };

afterEach(() => vi.unstubAllGlobals());

function harness(limitOptions: Partial<LimitOptions> = {}) {
  const limits = new UsageLimits({ perMinute: 99, dailyCalls: 99, dailyTokens: 1_000_000, ...limitOptions });
  const logged: string[] = [];
  const handler = createModelHandler(config, limits, line => logged.push(line));
  async function post(route: string, body: unknown, { closeEarly }: { closeEarly?: Promise<void> } = {}) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      method: 'POST', url: `/api/ai/${route}`, headers: { host: 'touchline.test', origin: ORIGIN, 'content-type': 'application/json' }, socket: { remoteAddress: '203.0.113.7' },
    }) as unknown as IncomingMessage;
    let status = 0; let payload: unknown; let headers: Record<string, string> = {};
    const res = Object.assign(new EventEmitter(), {
      writableEnded: false, destroyed: false,
      writeHead: (code: number, h: Record<string, string>) => { status = code; headers = h; },
      end: (value: string) => { payload = JSON.parse(value); (res as unknown as { writableEnded: boolean }).writableEnded = true; },
    }) as unknown as ServerResponse;
    void closeEarly?.then(() => res.emit('close'));
    await handler(req, res, () => { throw new Error('Unexpected next()'); });
    return { status, payload: payload as Record<string, any>, headers };
  }
  return { limits, post, logged };
}

/** A provider completion. `usage: null` omits the usage object; pass a partial object to model missing counters. */
function completion(content: string, usage: object | null = { prompt_tokens: 100, completion_tokens: 60, prompt_cache_hit_tokens: 20, completion_tokens_details: { reasoning_tokens: 30 } }) {
  return Response.json({ model: 'stub-flash', choices: [{ finish_reason: 'stop', message: { content } }], ...(usage ? { usage } : {}) });
}
const invalid = () => completion('{}');
const valid = (usage?: object | null) => completion(JSON.stringify(fixture()), usage);
const stubProvider = (...responses: (Response | Error | (() => Promise<Response>))[]) => {
  const upstream = vi.fn<typeof fetch>();
  for (const next of responses) {
    if (next instanceof Response) upstream.mockResolvedValueOnce(next);
    else if (next instanceof Error) upstream.mockRejectedValueOnce(next);
    else upstream.mockImplementationOnce(next);
  }
  vi.stubGlobal('fetch', upstream);
  return upstream;
};

describe('every provider receipt is charged once, before validation can discard it', () => {
  it('REGRESSION: two invalid responses of 100 input + 60 output tokens are charged 320 although the request fails', async () => {
    const { limits, post } = harness();
    const upstream = stubProvider(invalid(), invalid());
    const result = await post('generate', ask);
    expect(result.status).toBe(400);
    expect(result.payload.error).toContain('The model plan failed execution validation');
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(limits.snapshot()).toMatchObject({ providerCalls: 2, receiptedTokens: 320, estimatedTokens: 0, unreceiptedCalls: 0 });
  });

  it('first-attempt success: charged once and the metadata carries the same counters', async () => {
    const { limits, post } = harness();
    stubProvider(valid());
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(result.payload.meta.usage).toMatchObject({ inputTokens: 100, outputTokens: 60, requests: 1 });
    expect(limits.snapshot()).toMatchObject({ providerCalls: 1, receiptedTokens: 160 });
  });

  it('invalid then valid: both receipts are charged separately and the metadata total is not charged again', async () => {
    const { limits, post } = harness();
    stubProvider(invalid(), valid({ prompt_tokens: 150, completion_tokens: 90 }));
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(result.payload.meta.usage).toMatchObject({ inputTokens: 250, outputTokens: 150, requests: 2 });
    expect(limits.snapshot()).toMatchObject({ providerCalls: 2, receiptedTokens: 160 + 240 });   // 400, not 400 + 400
  });

  it('a known first receipt followed by a transport failure keeps the first charge and flags the lost second request', async () => {
    const { limits, post } = harness();
    stubProvider(invalid(), new TypeError('socket hang up'));
    const result = await post('generate', ask);
    expect(result.status).toBe(400);
    expect(result.payload.error).toContain('Could not connect to DeepSeek');
    const snapshot = limits.snapshot();
    expect(snapshot).toMatchObject({ providerCalls: 2, receiptedTokens: 160, unreceiptedCalls: 1 });
    expect(snapshot.estimatedTokens).toBeGreaterThan(MAX_OUTPUT_TOKENS);          // upper bound: every request byte as a token plus the maximum output
  });
});

describe('operations log', () => {
  it('writes one counts-only line per provider request, flagging a missing receipt, and never the prompt or output', async () => {
    const { post, logged } = harness();
    stubProvider(invalid(), valid(null));
    await post('generate', ask);
    const requests = logged.filter(line => JSON.parse(line).event === 'provider-request');
    expect(requests).toHaveLength(2);
    expect(JSON.parse(requests[0])).toMatchObject({ event: 'provider-request', inputTokens: 100, outputTokens: 60, totals: { receiptedTokens: 160 } });
    expect(JSON.parse(requests[1])).toMatchObject({ event: 'provider-request', unreceipted: true, totals: { unreceiptedCalls: 1 } });
    for (const line of logged) { expect(line).not.toContain(ask.prompt); expect(line).not.toContain('sk-accounting-test'); }
  });
});

describe('missing, partial and lost usage is never silently zero', () => {
  it('keeps known input and output when the optional cache and reasoning breakdowns are absent', async () => {
    const { limits, post } = harness();
    stubProvider(valid({ prompt_tokens: 100, completion_tokens: 60 }));
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(result.payload.meta.usage).toEqual({ inputTokens: 100, outputTokens: 60, cachedInputTokens: 0, reasoningTokens: 0, requests: 1 });
    expect(limits.snapshot()).toMatchObject({ receiptedTokens: 160, estimatedTokens: 0, unreceiptedCalls: 0 });
  });

  it('a response with no usable receipt is charged an upper-bound estimate and flagged, and the metadata states no total', async () => {
    const { limits, post } = harness();
    stubProvider(valid(null));
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(result.payload.meta).not.toHaveProperty('usage');
    const snapshot = limits.snapshot();
    expect(snapshot).toMatchObject({ receiptedTokens: 0, unreceiptedCalls: 1 });
    expect(snapshot.estimatedTokens).toBeGreaterThan(MAX_OUTPUT_TOKENS);
  });

  it('an unparseable provider envelope is an unreceipted call, not a free one', async () => {
    const { limits, post } = harness();
    stubProvider(new Response('<html>gateway page</html>', { status: 200 }), valid());
    const result = await post('generate', ask);
    expect(result.status).toBe(200);
    expect(limits.snapshot()).toMatchObject({ providerCalls: 2, receiptedTokens: 160, unreceiptedCalls: 1 });
  });

  it('a client that disconnects mid-request leaves an unreceipted call that is flagged and estimated', async () => {
    const { limits, post } = harness();
    let gone!: () => void;
    const disconnect = new Promise<void>(resolve => { gone = resolve; });
    stubProvider((): Promise<Response> => new Promise((_resolve, reject) => {
      const signal = (vi.mocked(fetch).mock.calls[0][1] as RequestInit).signal as AbortSignal;
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      setTimeout(gone, 10);
    }));
    const result = await post('generate', ask, { closeEarly: disconnect });
    expect(result.payload.error).toContain('cancelled');
    expect(limits.snapshot()).toMatchObject({ providerCalls: 1, receiptedTokens: 0, unreceiptedCalls: 1 });
    expect(limits.snapshot().estimatedTokens).toBeGreaterThan(MAX_OUTPUT_TOKENS);
  });

  it('a provider refusal for insufficient balance (HTTP 402) is an actionable error, is not billed or estimated, and is not retried', async () => {
    const { limits, post } = harness();
    const upstream = stubProvider(new Response('{"error":{"message":"Insufficient Balance"}}', { status: 402 }), valid());
    const result = await post('generate', ask);
    expect(result.status).toBe(400);
    expect(result.payload.error).toBe('Insufficient DeepSeek account balance. Check your balance.');
    expect(upstream).toHaveBeenCalledTimes(1);                                   // a refusal is not spent on a correction
    expect(JSON.stringify(result.payload)).not.toContain('sk-accounting-test');
    expect(limits.snapshot()).toMatchObject({ providerCalls: 1, receiptedTokens: 0, estimatedTokens: 0, unreceiptedCalls: 0 });
  });

  it('a provider refusal (HTTP 429) is a provider call but is not billed or estimated', async () => {
    const { limits, post } = harness();
    stubProvider(new Response('slow down', { status: 429 }));
    const result = await post('generate', ask);
    expect(result.status).toBe(400);
    expect(result.payload.error).toContain('rate limit');
    expect(limits.snapshot()).toMatchObject({ providerCalls: 1, receiptedTokens: 0, estimatedTokens: 0, unreceiptedCalls: 0 });
  });
});

describe('the budget contract is a soft per-process threshold, enforced before every provider request', () => {
  it('admits a task while recorded tokens are below the threshold and lets it overrun: 190 + 160 = 350 against 200', async () => {
    const { limits, post } = harness({ dailyTokens: 200 });
    limits.record({ usage: { inputTokens: 100, outputTokens: 90, cachedInputTokens: 0, reasoningTokens: 0, requests: 1 } });
    stubProvider(valid());
    expect((await post('generate', ask)).status).toBe(200);
    expect(limits.snapshot().receiptedTokens).toBe(350);          // documented overrun: one provider response past the threshold
    const upstream = stubProvider(valid());
    const next = await post('generate', ask);
    expect(next.status).toBe(429);
    expect(next.headers['retry-after']).toBeDefined();
    expect(upstream).not.toHaveBeenCalled();
  });

  it('does not let a correction bypass the threshold: the first response is charged, the retry is refused with 429, nothing is returned to apply', async () => {
    const { limits, post } = harness({ dailyTokens: 100 });
    const upstream = stubProvider(invalid(), valid());
    const result = await post('generate', ask);
    expect(result.status).toBe(429);
    expect(result.payload.error).toContain('token threshold');
    expect(result.payload.error).toContain('nothing was changed in your case');
    expect(result.payload).not.toHaveProperty('session');
    expect(Number(result.headers['retry-after'])).toBeGreaterThan(0);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(limits.snapshot()).toMatchObject({ providerCalls: 1, receiptedTokens: 160 });
  });

  it('the daily provider-call allowance also gates the correction and counts provider calls, not requests', async () => {
    const { limits, post } = harness({ dailyCalls: 1 });
    const upstream = stubProvider(invalid(), valid());
    const result = await post('generate', ask);
    expect(result.status).toBe(429);
    expect(result.payload.error).toContain('provider-call allowance');
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(limits.snapshot()).toMatchObject({ requests: 1, providerCalls: 1, receiptedTokens: 160 });   // one request, one provider call
  });
});

describe('throttling counts requests; accounting counts paid provider work', () => {
  it('a valid request refused before the provider (bad prompt) is a throttled request, not a provider call', async () => {
    const { limits, post } = harness();
    const upstream = stubProvider(valid());
    const result = await post('generate', { prompt: '' });
    expect(result.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
    expect(limits.snapshot()).toMatchObject({ providerCalls: 0, receiptedTokens: 0, estimatedTokens: 0 });
  });

  it('the per-client throttle refuses without any provider work and is not billed', async () => {
    const throttleLimits = harness({ perMinute: 1 });
    const upstream = stubProvider(valid());
    expect((await throttleLimits.post('generate', ask)).status).toBe(200);
    const refused = await throttleLimits.post('generate', ask);
    expect(refused.status).toBe(429);
    expect(refused.payload.error).toContain('Too many model requests');
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(throttleLimits.limits.snapshot()).toMatchObject({ providerCalls: 1, receiptedTokens: 160 });
  });
});
