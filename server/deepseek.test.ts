import { afterEach, describe, expect, it, vi } from 'vitest';
import { callModel, modelStatus } from './deepseek';

const key = 'test-secret-not-for-prompt';
const schema = { type: 'object', properties: { plans: { type: 'array' } } };
const prompt = '7号在右侧遭到夹击';
const call = (signal = new AbortController().signal) => callModel(key, schema, prompt, signal);

const usage = {
  prompt_tokens: 125, completion_tokens: 80, prompt_cache_hit_tokens: 64,
  completion_tokens_details: { reasoning_tokens: 30 },
};

function completion(content = '{"plans":[]}', finish_reason = 'stop', tokens: unknown = usage) {
  return Response.json({ model: 'actual-model-id', usage: tokens,
    choices: [{ finish_reason, message: { content, reasoning_content: 'private reasoning' } }] });
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('DeepSeek HTTP transport', () => {
  it('sends the key only in the header and requests unstreamed JSON with the supplied schema', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(completion());
    vi.stubGlobal('fetch', upstream);
    await expect(call()).resolves.toEqual({
      output: { plans: [] }, model: 'actual-model-id',
      usage: { inputTokens: 125, outputTokens: 80, cachedInputTokens: 64, reasoningTokens: 30, requests: 1 },
    });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    const headers = new Headers(init?.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${key}`);
    expect(headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: 'Return only a JSON object conforming to this schema: ' + JSON.stringify(schema) },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      thinking: { type: 'enabled' }, reasoning_effort: 'low', max_tokens: 16384, stream: false,
    });
    expect(init?.body).not.toContain(key);
  });

  it('omits usage if the provider does not supply all requested counters', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(completion('{"plans":[]}', 'stop', { prompt_tokens: 125 })));
    expect((await call()).usage).toBeUndefined();
  });

  it('does not contact DeepSeek when the request is already cancelled', async () => {
    const upstream = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', upstream);
    const controller = new AbortController();
    controller.abort(key);
    await expect(call(controller.signal)).rejects.toThrow('cancelled');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('passes on caller cancellation while waiting for headers', async () => {
    const controller = new AbortController();
    const upstream = vi.fn<typeof fetch>().mockImplementation((_, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', upstream);
    const pending = call(controller.signal);
    const rejected = expect(pending).rejects.toThrow('cancelled');
    controller.abort(key);
    await rejected;
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  function delayedBody() {
    let reading!: () => void;
    const readingBody = new Promise<void>(resolve => { reading = resolve; });
    const upstream = vi.fn<typeof fetch>().mockImplementation(async (_, init) => new Response(new ReadableStream({
      start(stream) {
        init?.signal?.addEventListener('abort', () => stream.error(init.signal?.reason), { once: true });
      },
      pull() { reading(); return new Promise<void>(() => {}); },
    }, { highWaterMark: 0 })));
    vi.stubGlobal('fetch', upstream);
    return { readingBody, upstream };
  }

  it('passes on caller cancellation after headers while reading the body', async () => {
    const { readingBody, upstream } = delayedBody();
    const controller = new AbortController();
    const rejected = expect(call(controller.signal)).rejects.toThrow('cancelled');
    await readingBody;
    controller.abort(key);
    await rejected;
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('times out an unfinished response body after three minutes', async () => {
    vi.useFakeTimers();
    const { readingBody, upstream } = delayedBody();
    const rejected = expect(call()).rejects.toThrow('exceeded three minutes');
    await readingBody;
    await vi.advanceTimersByTimeAsync(179999);
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await rejected;
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it.each([[401, 'API key'], [402, 'balance'], [429, 'rate limit'], [503, 'service']] as const)(
    'does not expose the raw body or retry HTTP %i', async (status, message) => {
      const upstream = vi.fn<typeof fetch>().mockResolvedValue(new Response(key, { status }));
      vi.stubGlobal('fetch', upstream);
      const error = await call().catch((err: Error) => err.message);
      expect(error).toContain(message);
      expect(error).not.toContain(key);
      expect(upstream).toHaveBeenCalledTimes(1);
    },
  );

  it('does not expose raw network errors', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error(key)));
    const error = await call().catch((err: Error) => err.message);
    expect(error).toContain('network');
    expect(error).not.toContain(key);
  });

  it.each([
    ['blank', '   ', 'stop'], ['truncated', '{"plans":[]}', 'length'],
    ['malformed', '{"plans":', 'stop'], ['non-object JSON', '[]', 'stop'],
  ])('marks %s content as invalid while retaining usage for correction', async (_label, content, reason) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(completion(content, reason)));
    expect(await call()).toEqual({
      contentError: expect.any(String),
      usage: { inputTokens: 125, outputTokens: 80, cachedInputTokens: 64, reasoningTokens: 30, requests: 1 },
    });
  });

  it('reports missing credentials without a probe or completion request', async () => {
    const upstream = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', upstream);
    await expect(modelStatus(undefined)).resolves.toMatchObject({ ready: false, model: 'deepseek-flash' });
    await expect(callModel(undefined, schema, prompt, new AbortController().signal)).rejects.toThrow('DEEPSEEK_API_KEY');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('probes readiness only at the DeepSeek models endpoint', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ object: 'list', data: [] }));
    vi.stubGlobal('fetch', upstream);
    await expect(modelStatus(key)).resolves.toMatchObject({ ready: true, provider: 'DeepSeek API', model: 'deepseek-flash' });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/models');
    expect(init?.redirect).toBe('error');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${key}`);
    expect(init?.body).toBeUndefined();
  });

  it('bounds the readiness probe at eight seconds', async () => {
    vi.useFakeTimers();
    const upstream = vi.fn<typeof fetch>().mockImplementation((_, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', upstream);
    const pending = modelStatus(key);
    await vi.advanceTimersByTimeAsync(7999);
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ ready: false });
    expect(upstream.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
