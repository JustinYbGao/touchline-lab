import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UsageLimits } from './limits';
import { createProductionServer, drainAndExit, loadConfig, type ProductionConfig } from './production';

const KEY = 'sk-test-secret-key-never-in-responses';
const baseEnv = { DEEPSEEK_API_KEY: KEY, ALLOWED_ORIGINS: 'https://touchline.test', BASIC_AUTH_USER: 'coach', BASIC_AUTH_PASSWORD: 'a-long-enough-password' };
const basic = (user: string, password: string) => 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64');

describe('production configuration', () => {
  it('requires the server key, an https origin and access credentials, without echoing secrets', () => {
    expect(loadConfig(baseEnv)).toMatchObject({ port: 8080, host: '0.0.0.0', trustProxy: false, limits: { perMinute: 4, dailyCalls: 150, dailyTokens: 3_000_000 } });
    expect(() => loadConfig({ ...baseEnv, DEEPSEEK_API_KEY: '' })).toThrow(/DEEPSEEK_API_KEY/);
    expect(() => loadConfig({ ...baseEnv, ALLOWED_ORIGINS: '' })).toThrow(/ALLOWED_ORIGINS/);
    expect(() => loadConfig({ ...baseEnv, ALLOWED_ORIGINS: 'http://touchline.test' })).toThrow(/https/);
    expect(() => loadConfig({ ...baseEnv, ALLOWED_ORIGINS: 'https://REPLACE-WITH-AVAILABLE-APP-NAME.fly.dev' })).toThrow(/placeholder/);
    expect(() => loadConfig({ ...baseEnv, ALLOWED_ORIGINS: 'https://touchline.test/' })).toThrow(/bare origins/);
    expect(() => loadConfig({ ...baseEnv, BASIC_AUTH_PASSWORD: 'short' })).toThrow(/12 characters/);
    expect(() => loadConfig({ ...baseEnv, BASIC_AUTH_USER: '', BASIC_AUTH_PASSWORD: '' })).toThrow(/Access control is required/);
    expect(loadConfig({ ...baseEnv, BASIC_AUTH_USER: '', BASIC_AUTH_PASSWORD: '', ALLOW_UNAUTHENTICATED: '1' }).auth).toBeNull();
    expect(() => loadConfig({ ...baseEnv, RATE_LIMIT_PER_MINUTE: '0' })).toThrow(/RATE_LIMIT_PER_MINUTE/);
    expect(() => loadConfig({ ...baseEnv, DAILY_TOKEN_THRESHOLD: '-1' })).toThrow(/DAILY_TOKEN_THRESHOLD/);
    expect(loadConfig(baseEnv).shutdownGraceMs).toBe(190_000);
    expect(() => loadConfig({ ...baseEnv, SHUTDOWN_GRACE_MS: '0' })).toThrow(/SHUTDOWN_GRACE_MS/);
    expect(() => loadConfig({ ...baseEnv, DAILY_PROVIDER_CALL_CAP: 'x' })).toThrow(/DAILY_PROVIDER_CALL_CAP/);
    for (const bad of [{ DEEPSEEK_API_KEY: '' }, { BASIC_AUTH_PASSWORD: 'short' }, { ALLOWED_ORIGINS: 'http://x.test' }]) {
      try { loadConfig({ ...baseEnv, ...bad }); } catch (error) { expect((error as Error).message).not.toContain(KEY); expect((error as Error).message).not.toContain('a-long-enough-password'); }
    }
  });
});

describe('usage limits', () => {
  const usage = (inputTokens: number, outputTokens: number) => ({ usage: { inputTokens, outputTokens, cachedInputTokens: 0, reasoningTokens: 0, requests: 1 } });
  it('throttles each client per rolling minute and reports when to retry', () => {
    let now = Date.UTC(2026, 10, 26, 12, 0, 0);
    const limits = new UsageLimits({ perMinute: 2, dailyCalls: 99, dailyTokens: 1000 }, () => now);
    expect(limits.throttle('a')).toBeUndefined();
    expect(limits.throttle('a')).toBeUndefined();
    expect(limits.throttle('a')).toMatchObject({ status: 429, retryAfter: 60 });
    expect(limits.throttle('b')).toBeUndefined();                 // another client is unaffected
    now += 61_000;
    expect(limits.throttle('a')).toBeUndefined();                 // the window moved on
    expect(limits.snapshot()).toMatchObject({ requests: 4, providerCalls: 0 });   // throttling counts requests, never provider work
  });
  it('counts provider calls, not requests, against the daily call allowance, and resets at midnight UTC', () => {
    let now = Date.UTC(2026, 10, 26, 23, 50, 0);
    const limits = new UsageLimits({ perMinute: 99, dailyCalls: 3, dailyTokens: 1_000_000 }, () => now);
    for (let i = 0; i < 3; i++) expect(limits.admitProviderCall()).toBeUndefined();
    const refused = limits.admitProviderCall()!;
    expect(refused.message).toMatch(/provider-call allowance/);
    expect(refused.retryAfter).toBe(600);
    now += 11 * 60_000;
    expect(limits.admitProviderCall()).toBeUndefined();
    expect(limits.snapshot()).toMatchObject({ providerCalls: 1 });
  });
  it('stops admitting provider calls once recorded tokens reach the soft threshold, and states the overrun it allows', () => {
    const limits = new UsageLimits({ perMinute: 99, dailyCalls: 99, dailyTokens: 200 });
    limits.record(usage(100, 90));                                // 190 < 200: still admitted
    expect(limits.admitProviderCall()).toBeUndefined();
    limits.record(usage(100, 60));                                // the admitted call reported 160: 350 recorded, past the threshold
    expect(limits.snapshot().receiptedTokens).toBe(350);
    expect(limits.admitProviderCall()!.message).toMatch(/token threshold/);
  });
  it('charges a request that may have been billed without a receipt as a flagged upper-bound estimate', () => {
    const limits = new UsageLimits({ perMinute: 99, dailyCalls: 99, dailyTokens: 100_000 });
    limits.record({ unreceipted: { requestBytes: 2000 } });
    expect(limits.snapshot()).toMatchObject({ receiptedTokens: 0, estimatedTokens: 2000 + 16384, unreceiptedCalls: 1 });
    const strict = new UsageLimits({ perMinute: 99, dailyCalls: 99, dailyTokens: 10_000 });
    strict.record({ unreceipted: { requestBytes: 2000 } });
    expect(strict.admitProviderCall()).toMatchObject({ status: 429 });   // the estimate counts toward the threshold
  });
});

describe('production server', () => {
  let root: string; let server: Server; let port = 0; let config: ProductionConfig;
  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), 'touchline-prod-'));
    const dist = path.join(root, 'dist');
    mkdirSync(path.join(dist, 'assets'), { recursive: true });
    writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Touchline</title>');
    writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
    writeFileSync(path.join(dist, '.hidden'), 'hidden');
    writeFileSync(path.join(root, 'secret.txt'), 'outside the dist folder');
    config = { ...loadConfig({ ...baseEnv, DIST_DIR: dist, RATE_LIMIT_PER_MINUTE: '2' }) };
    server = createProductionServer(config, () => {}).server;
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => { await new Promise(resolve => server.close(resolve)); rmSync(root, { recursive: true, force: true }); });

  const call = (route: string, init: { method?: string; headers?: Record<string, string>; body?: string; rawPath?: boolean } = {}) =>
    new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; text: string }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: route, method: init.method ?? 'GET', headers: { host: 'touchline.test', ...init.headers } }, res => {
        let text = ''; res.setEncoding('utf8'); res.on('data', chunk => { text += chunk; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
      });
      req.on('error', reject); req.end(init.body);
    });
  const authed = { authorization: basic('coach', 'a-long-enough-password') };

  it('answers the health check without credentials and without revealing configuration', async () => {
    const result = await call('/healthz');
    expect(result).toMatchObject({ status: 200, text: '{"ok":true}' });
    expect(result.text).not.toContain(KEY);
  });

  it('requires credentials for the app and the model endpoints, and compares them exactly', async () => {
    const challenge = await call('/');
    expect(challenge.status).toBe(401);
    expect(String(challenge.headers['www-authenticate'])).toContain('Basic');
    expect((await call('/', { headers: { authorization: basic('coach', 'a-long-enough-passwor') } })).status).toBe(401);
    expect((await call('/', { headers: { authorization: basic('other', 'a-long-enough-password') } })).status).toBe(401);
    expect((await call('/api/ai/status')).status).toBe(401);
    expect((await call('/', { headers: authed })).status).toBe(200);
  });

  it('serves the app shell with security headers, long caching for hashed assets and a fallback only for routes', async () => {
    const page = await call('/compare', { headers: authed });
    expect(page).toMatchObject({ status: 200 });
    expect(page.text).toContain('<title>Touchline</title>');
    expect(String(page.headers['content-security-policy'])).toContain("default-src 'self'");
    expect(String(page.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
    expect(page.headers['x-content-type-options']).toBe('nosniff');
    expect(page.headers['strict-transport-security']).toBeDefined();
    expect(page.headers['cache-control']).toBe('no-cache');
    const asset = await call('/assets/app.js', { headers: authed });
    expect(asset.headers['cache-control']).toContain('immutable');
    expect(String(asset.headers['content-type'])).toContain('javascript');
    expect((await call('/assets/missing.js', { headers: authed })).status).toBe(404);
  });

  it('does not serve files outside the build folder or hidden files', async () => {
    for (const route of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt', '/.hidden', '/%00']) {
      const result = await call(route, { headers: authed });
      expect(result.text).not.toContain('outside the dist folder');
      expect(result.text).not.toBe('hidden');
      expect([400, 404]).toContain(result.status);
    }
    expect((await call('/', { method: 'DELETE', headers: authed })).status).toBe(405);
  });

  it('refuses model requests from another origin or host before doing anything else', async () => {
    const post = { method: 'POST', headers: { ...authed, 'content-type': 'application/json' }, body: '{}' };
    expect((await call('/api/ai/generate', { ...post, headers: { ...post.headers, origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call('/api/ai/generate', { ...post, headers: { ...post.headers, 'sec-fetch-site': 'cross-site' } })).status).toBe(403);
    expect((await call('/api/ai/generate', { ...post, headers: { ...post.headers, host: 'attacker.example' } })).status).toBe(403);
    expect((await call('/api/ai/unknown', { method: 'POST', headers: authed })).status).toBe(404);
  });

  it('limits model tasks per client (429 with Retry-After) and never puts the key in a response', async () => {
    const post = { method: 'POST', headers: { ...authed, 'content-type': 'application/json', origin: 'https://touchline.test' }, body: '{"prompt":""}' };
    const results = [await call('/api/ai/generate', post), await call('/api/ai/generate', post), await call('/api/ai/generate', post)];
    expect(results.map(item => item.status)).toEqual([400, 400, 429]);   // invalid prompts are rejected before any provider call
    expect(Number(results[2].headers['retry-after'])).toBeGreaterThan(0);
    for (const item of results) expect(item.text).not.toContain(KEY);
  });
});

describe('long model responses and shutdown', () => {
  const config = loadConfig({ ...baseEnv, ALLOW_UNAUTHENTICATED: '0' });
  it('does not cap response time and keeps idle connections open longer than a proxy keeps its own', () => {
    const { server } = createProductionServer(config, () => {});
    expect(server.timeout).toBe(0);                                   // no socket timeout: a model task may answer after ~3 minutes
    expect(server.keepAliveTimeout).toBeGreaterThan(65_000);          // longer than typical proxy idle settings (Node's default is 5 s)
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
    expect(server.requestTimeout).toBeGreaterThanOrEqual(server.headersTimeout);
  });

  it('waits for a running request on shutdown, then exits once it has finished', async () => {
    const { server } = createProductionServer(config, () => {});
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    server.removeAllListeners('request');
    server.on('request', async (_req, res) => { await gate; res.end('late answer'); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const answer = new Promise<string>((resolve, reject) => { request({ host: '127.0.0.1', port, path: '/slow' }, res => { let text = ''; res.on('data', c => { text += c; }); res.on('end', () => resolve(text)); }).on('error', reject).end(); });
    await new Promise(resolve => setTimeout(resolve, 100));
    const exits: number[] = []; const logs: string[] = [];
    drainAndExit(server, 5_000, code => exits.push(code), line => logs.push(line));
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(exits).toEqual([]);                                         // still running: not cut off
    release();
    expect(await answer).toBe('late answer');                          // the in-flight answer was delivered
    await new Promise(resolve => setTimeout(resolve, 200));
    expect(exits).toEqual([0]);
    expect(JSON.parse(logs[0])).toMatchObject({ event: 'shutdown', why: 'drained' });
  });

  it('exits after the grace period when a request never finishes', async () => {
    const { server } = createProductionServer(config, () => {});
    server.removeAllListeners('request');
    server.on('request', () => { /* never answers */ });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const pending = request({ host: '127.0.0.1', port, path: '/stuck' }); pending.on('error', () => {}); pending.end();
    await new Promise(resolve => setTimeout(resolve, 100));
    const exits: number[] = []; const logs: string[] = [];
    drainAndExit(server, 300, code => exits.push(code), line => logs.push(line));
    await new Promise(resolve => setTimeout(resolve, 700));
    expect(exits).toEqual([0]);
    expect(JSON.parse(logs[0]).why).toMatch(/grace of 300 ms elapsed/);
    pending.destroy(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  });
});

describe('the self-hosted deployment files agree with the server they configure (nothing here is deployed)', () => {
  const compose = readFileSync('deploy/docker-compose.yml', 'utf8');
  const caddy = readFileSync('deploy/Caddyfile.touchline', 'utf8');
  const envText = readFileSync('deploy/touchline.env.example', 'utf8');
  const strip = (text: string) => text.split('\n').filter(line => !line.trim().startsWith('#')).join('\n');
  const parseEnv = (text: string) => Object.fromEntries(strip(text).split('\n').filter(line => line.includes('=')).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));

  it('the env template loads as the proposed limits once the placeholders and the two blanks are filled, and is refused while unfilled', () => {
    const template = parseEnv(envText);
    expect(template.DEEPSEEK_API_KEY).toBe('');                  // blank on purpose
    expect(template.BASIC_AUTH_PASSWORD).toBe('');
    expect(() => loadConfig({ ...template })).toThrow(/DEEPSEEK_API_KEY/);                                         // missing secrets
    expect(() => loadConfig({ ...template, DEEPSEEK_API_KEY: KEY, BASIC_AUTH_PASSWORD: 'a-long-enough-password' })).toThrow(/placeholder/);   // unreplaced origin
    const loaded = loadConfig({ ...template, DEEPSEEK_API_KEY: KEY, BASIC_AUTH_PASSWORD: 'a-long-enough-password', ALLOWED_ORIGINS: 'https://touchline.example.test' });
    expect(loaded).toMatchObject({ trustProxy: false, shutdownGraceMs: 190_000, limits: { perMinute: 6, dailyCalls: 12, dailyTokens: 100_000 } });
    expect(loaded.auth?.user).toBe('judge');
    expect(envText).not.toMatch(/sk-[A-Za-z0-9]{8,}/);
  });

  it('the compose file publishes the app on loopback only, with no secrets, one container, and a stop wait longer than the drain', () => {
    const active = strip(compose);
    expect(active.match(/^\s*-\s*"([^"]*:\d+:\d+)"/gm)).toHaveLength(1);                                       // exactly one published port
    expect(active).toContain('"127.0.0.1:8080:8080"');
    expect(active).not.toMatch(/0\.0\.0\.0|"8080:8080"|\bhost\b network_mode|network_mode:\s*host|privileged/);
    expect(active).toMatch(/env_file:\s*\/opt\/touchline\/touchline\.env/);
    expect(active).not.toMatch(/DEEPSEEK_API_KEY|BASIC_AUTH_PASSWORD|sk-[A-Za-z0-9]{8,}|environment:/);   // all settings come from the server-only file
    expect(active).toMatch(/mem_limit:\s*512m/);
    expect(active).toMatch(/memswap_limit:\s*512m/);
    expect(active).toMatch(/read_only:\s*true/);
    expect(active).toMatch(/cap_drop:\s*\n\s*-\s*ALL/);
    expect(active).toMatch(/no-new-privileges:true/);
    expect(active).toMatch(/restart:\s*unless-stopped/);
    expect((active.match(/^  [a-z][a-z0-9-]*:\s*$/gm) ?? []).filter(line => !/^  (touchline):/.test(line))).toEqual([]);   // a single service
    const grace = Number(active.match(/stop_grace_period:\s*(\d+)s/)?.[1]);
    expect(grace).toBeGreaterThan(Number(parseEnv(envText).SHUTDOWN_GRACE_MS) / 1000);
    expect(compose).toMatch(/Only this project's container is touched/);   // the warning about the retained database stays with the file
  });

  it('the Caddy block is one appendable site block that proxies to the loopback port with a timeout above the worst model task', () => {
    const active = strip(caddy).trim();
    expect(active.split('\n')[0]).toMatch(/^[a-z0-9.-]+\.[a-z]+ \{$/);                                          // a site address, not a global options block
    expect(active).toContain('reverse_proxy 127.0.0.1:8080');
    expect(active).not.toMatch(/0\.0\.0\.0|^:\d+\s*\{|^import |^\{/m);      // no wildcard listener, no bare-port site, no import, no global options block
    const seconds = Number(active.match(/response_header_timeout\s+(\d+)s/)?.[1]);
    expect(seconds).toBeGreaterThanOrEqual(2 * 180);                                                        // two provider attempts of 180 s each
    expect(active).not.toMatch(/touchline-lab-judge|DEEPSEEK|PASSWORD|sk-/);
    expect(active.match(/^[a-z0-9.-]+ \{$/gm)).toHaveLength(1);                                             // exactly one site
  });

  it('the Dockerfile and the compose file agree on the port, the image runs as a non-root user and nothing in the image holds a secret', () => {
    const docker = readFileSync('Dockerfile', 'utf8');
    expect(docker).toContain('EXPOSE 8080');
    expect(docker).toContain('PORT=8080');
    expect(docker).toMatch(/^USER node$/m);
    expect(docker).toMatch(/CMD \["node", "dist-server\/production\.js"\]/);
    expect(docker).toMatch(/HEALTHCHECK[^\n]*\/healthz/);
    expect(docker).not.toMatch(/DEEPSEEK|BASIC_AUTH_PASSWORD|sk-[A-Za-z0-9]{8,}/);
  });

  it('the Fly template is marked superseded and is no longer the active route', () => {
    const fly = readFileSync('deploy/historical/fly.toml', 'utf8');
    expect(fly.split('\n')[0]).toMatch(/^# SUPERSEDED 2026-11-29/);
    expect(() => readFileSync('fly.toml', 'utf8')).toThrow();
  });
});
