// Local development wiring of the thinking-mode policy: a MODEL_MODE value in the environment FILE must reach the server plugin, a shell value must win over
// the file, an invalid value must stop start-up, and nothing may reach the client bundle. Temporary files only: the real .env.local is never read or changed.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { MinimalPluginContextWithoutEnvironment, ViteDevServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixture } from '../src/ai/fixtures';
import { loadServerSettings } from './local-env';
import { aiPlugin } from './plugin';

const dirs: string[] = [];
const envDir = (text: string) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-env-')); dirs.push(dir); fs.writeFileSync(path.join(dir, '.env.local'), text); return dir; };
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true }); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const FILE = 'DEEPSEEK_API_KEY=sk-temp-file-key\nMODEL_MODE_INTAKE=fast\nMODEL_MODE_BRIEF=reasoning\nUNRELATED_SETTING=1\n';

describe('loading the mode policy from the local environment file', () => {
  it('reads MODEL_MODE_* and the key from the file, and every other task keeps the original reasoning mode', () => {
    const { apiKey, modes } = loadServerSettings('development', envDir(FILE));
    expect(apiKey).toBe('sk-temp-file-key');
    expect(modes.intake).toBe('fast');
    expect(Object.entries(modes).filter(([task]) => task !== 'intake').every(([, mode]) => mode === 'reasoning')).toBe(true);
  });
  it('MODEL_MODE_DEFAULT in the file applies to every task not named', () => {
    const { modes } = loadServerSettings('development', envDir('MODEL_MODE_DEFAULT=fast\nMODEL_MODE_TRAINING=reasoning\n'));
    expect(modes.generate).toBe('fast'); expect(modes.training).toBe('reasoning');
  });
  it('a value set in the shell wins over the file', () => {
    vi.stubEnv('MODEL_MODE_INTAKE', 'reasoning');
    expect(loadServerSettings('development', envDir(FILE)).modes.intake).toBe('reasoning');
    vi.stubEnv('MODEL_MODE_BRIEF', 'fast');
    expect(loadServerSettings('development', envDir(FILE)).modes.brief).toBe('fast');
  });
  it('an invalid value in the file stops start-up instead of silently using another mode', () => {
    expect(() => loadServerSettings('development', envDir('MODEL_MODE_INTAKE=turbo\n'))).toThrow('MODEL_MODE_INTAKE');
    expect(() => loadServerSettings('development', envDir('MODEL_MODE_DEFAULT=Fast\n'))).toThrow('MODEL_MODE_DEFAULT');
  });
  it('no file, no setting: every task is reasoning, as before', () => {
    const { modes } = loadServerSettings('development', envDir('DEEPSEEK_API_KEY=sk-x\n'));
    expect(Object.values(modes).every(mode => mode === 'reasoning')).toBe(true);
  });
});

describe('the policy reaches the real plugin and changes the request', () => {
  function middlewareFor(plugin: ReturnType<typeof aiPlugin>) {
    let middleware!: (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>;
    const hook = plugin.configureServer;
    if (typeof hook !== 'function') throw new Error('Missing configureServer hook');
    hook.call({} as MinimalPluginContextWithoutEnvironment, { middlewares: { use: (handler: typeof middleware) => { middleware = handler; } } } as unknown as ViteDevServer);
    return async (route: string, body: object) => {
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method: 'POST', url: `/api/ai/${route}`, headers: { host: 'localhost:5173', 'content-type': 'application/json' } }) as unknown as IncomingMessage;
      let status = 0;
      const res = Object.assign(new EventEmitter(), { writeHead: (code: number) => { status = code; }, end: () => {} }) as unknown as ServerResponse;
      await middleware(req, res, () => { throw new Error('Unexpected next()'); });
      return status;
    };
  }
  const clarification = { message: 'Who has the ball?', questions: ['Who has the ball?'], session: null, constraints: [], resources: null };
  const answer = (content: object) => Response.json({ model: 'stub', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });

  it('a file setting of fast sends thinking disabled for that task only; an unconfigured task keeps thinking enabled with low effort', async () => {
    const { apiKey, modes } = loadServerSettings('development', envDir(FILE));
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(answer(clarification)).mockResolvedValueOnce(answer(fixture()));
    vi.stubGlobal('fetch', upstream);
    const post = middlewareFor(aiPlugin(apiKey, modes));
    expect(await post('coach/intake', { prompt: 'Help my team.', purpose: 'match-preparation', conversation: [] })).toBe(200);
    expect(await post('generate', { prompt: 'Our #6 is pressed centrally and must decide quickly.' })).toBe(200);
    const sent = upstream.mock.calls.map(call => JSON.parse(String(call[1]?.body)));
    expect(sent[0]).toMatchObject({ thinking: { type: 'disabled' } }); expect(sent[0]).not.toHaveProperty('reasoning_effort');
    expect(sent[1]).toMatchObject({ thinking: { type: 'enabled' }, reasoning_effort: 'low' });
  });
  it('without the file setting the same request is the original one (the control)', async () => {
    const { apiKey, modes } = loadServerSettings('development', envDir('DEEPSEEK_API_KEY=sk-x\n'));
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(answer(clarification));
    vi.stubGlobal('fetch', upstream);
    await middlewareFor(aiPlugin(apiKey, modes))('coach/intake', { prompt: 'Help my team.', purpose: 'match-preparation', conversation: [] });
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toMatchObject({ thinking: { type: 'enabled' }, reasoning_effort: 'low' });
  });
});

describe('server-only', () => {
  it('the Vite config hands the settings to the server plugin only: no define, no envPrefix, nothing for the client', () => {
    const config = fs.readFileSync('vite.config.ts', 'utf8');
    expect(config).toContain('loadServerSettings');
    expect(config).not.toMatch(/\bdefine\s*:/); expect(config).not.toMatch(/envPrefix/);
    expect(fs.readFileSync('server/local-env.ts', 'utf8')).not.toMatch(/import\.meta\.env|VITE_/);
  });
});
