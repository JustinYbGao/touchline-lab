import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { UsageLimits, type LimitOptions } from './limits.ts';
import { createAiMiddleware, type AiMiddlewareOptions } from './plugin.ts';
import { policyFromEnv, type ModePolicy } from './policy.ts';
import { validateAllowedOrigin } from './requests.ts';

export interface ProductionConfig {
  port: number;
  host: string;
  apiKey: string;
  allowedOrigins: string[];
  auth: { user: string; password: string } | null;
  trustProxy: boolean;
  limits: LimitOptions;
  /** Thinking mode per model task (`MODEL_MODE_DEFAULT`, `MODEL_MODE_<TASK>`). Every task defaults to the original reasoning mode. */
  modes: ModePolicy;
  distDir: string;
  /** How long a SIGTERM/SIGINT waits for running requests before the process exits anyway. The default (190 s) covers one 180 s provider attempt, NOT a task that needs a correction (about 360 s). */
  shutdownGraceMs: number;
}

const integer = (value: string | undefined, fallback: number, name: string) => {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`${name} must be a positive whole number.`);
  return parsed;
};

/** Reads and validates the deployment environment. Throws with a message naming the variable, never with its value. */
export function loadConfig(env: Record<string, string | undefined>): ProductionConfig {
  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY is required (server environment only).');
  const origins = (env.ALLOWED_ORIGINS ?? '').split(',').map(item => item.trim()).filter(Boolean);
  if (!origins.length) throw new Error('ALLOWED_ORIGINS is required, for example https://touchline.example.com');
  for (const origin of origins) {
    if (/replace/i.test(origin)) throw new Error('ALLOWED_ORIGINS still contains a REPLACE placeholder. Set the real public origin.');
    let url: URL;
    try { url = new URL(origin); } catch { throw new Error('ALLOWED_ORIGINS must contain full origins such as https://touchline.example.com'); }
    if (url.origin !== origin) throw new Error('ALLOWED_ORIGINS entries must be bare origins without a path or trailing slash.');
    if (url.protocol !== 'https:' && env.ALLOW_INSECURE_ORIGINS !== '1') throw new Error('ALLOWED_ORIGINS must use https (set ALLOW_INSECURE_ORIGINS=1 only for a local trial).');
  }
  const user = env.BASIC_AUTH_USER ?? '';
  const password = env.BASIC_AUTH_PASSWORD ?? '';
  let auth: ProductionConfig['auth'] = null;
  if (user || password) {
    if (!user || password.length < 12) throw new Error('BASIC_AUTH_USER and a BASIC_AUTH_PASSWORD of at least 12 characters are both required.');
    auth = { user, password };
  } else if (env.ALLOW_UNAUTHENTICATED !== '1') {
    throw new Error('Access control is required: set BASIC_AUTH_USER and BASIC_AUTH_PASSWORD (or ALLOW_UNAUTHENTICATED=1 for a private network trial).');
  }
  return {
    port: integer(env.PORT, 8080, 'PORT'), host: env.HOST?.trim() || '0.0.0.0', apiKey, allowedOrigins: origins, auth,
    trustProxy: env.TRUST_PROXY === '1',
    limits: {
      perMinute: integer(env.RATE_LIMIT_PER_MINUTE, 4, 'RATE_LIMIT_PER_MINUTE'),
      dailyCalls: integer(env.DAILY_PROVIDER_CALL_CAP, 150, 'DAILY_PROVIDER_CALL_CAP'),
      dailyTokens: integer(env.DAILY_TOKEN_THRESHOLD, 3_000_000, 'DAILY_TOKEN_THRESHOLD'),
    },
    modes: policyFromEnv(env),
    distDir: path.resolve(env.DIST_DIR ?? 'dist'),
    shutdownGraceMs: integer(env.SHUTDOWN_GRACE_MS, 190_000, 'SHUTDOWN_GRACE_MS'),
  };
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.csv': 'text/csv; charset=utf-8',
};

const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self'",
  "connect-src 'self'", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

function securityHeaders(https: boolean): Record<string, string> {
  return {
    'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    ...(https ? { 'strict-transport-security': 'max-age=31536000' } : {}),
  };
}

function sameSecret(given: string, expected: string) {
  const a = Buffer.from(given); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function authorized(req: IncomingMessage, auth: NonNullable<ProductionConfig['auth']>) {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Basic ')) return false;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const split = decoded.indexOf(':');
  if (split < 0) return false;
  const userOk = sameSecret(decoded.slice(0, split), auth.user);
  const passwordOk = sameSecret(decoded.slice(split + 1), auth.password);
  return userOk && passwordOk;
}

function clientKey(req: IncomingMessage, trustProxy: boolean) {
  const forwarded = trustProxy && typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

async function serveStatic(config: ProductionConfig, req: IncomingMessage, res: ServerResponse, headers: Record<string, string>) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD', ...headers }); res.end(); return; }
  let pathname: string;
  try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname); }
  catch { res.writeHead(400, headers); res.end('Bad request'); return; }
  if (pathname.includes('\0')) { res.writeHead(400, headers); res.end('Bad request'); return; }
  const wanted = path.resolve(config.distDir, '.' + pathname);
  const inside = wanted === config.distDir || wanted.startsWith(config.distDir + path.sep);
  const hidden = pathname.split('/').some(part => part.startsWith('.'));
  let file = wanted;
  let found = false;
  if (inside && !hidden) {
    try { found = (await stat(file)).isFile(); } catch { found = false; }
    if (!found && !path.extname(pathname)) { file = path.join(config.distDir, 'index.html'); found = true; }   // single-page fallback for routes, never for missing assets
  }
  if (!found) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...headers }); res.end('Not found'); return; }
  const body = await readFile(file);
  const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': cache, ...headers });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** The model endpoints with the deployment's origin check, request throttle, provider-call gate and receipt accounting wired in. Needs no listening socket. */
export function createModelHandler(config: ProductionConfig, limits: UsageLimits, log: (line: string) => void = () => {},
  /** Extra gate for an experiment with its own hard budget (qa/bench-budget.ts). It runs first, so a refusal does not count against `limits`. Production passes none. */
  extra: Pick<AiMiddlewareOptions, 'beforeProviderCall' | 'onProviderReceipt' | 'onProviderNotCharged'> = {}) {
  return createAiMiddleware(config.apiKey, {
    validateRequest: req => validateAllowedOrigin(req.headers.host, req.headers.origin, typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined, config.allowedOrigins),
    beforeModelTask: req => limits.throttle(clientKey(req, config.trustProxy)),
    beforeProviderCall: request => {
      const refused = extra.beforeProviderCall?.(request);
      if (refused) return refused;
      const limited = limits.admitProviderCall();
      if (limited) extra.onProviderNotCharged?.();                  // the extra gate had admitted it: give its reservation back
      return limited;
    },
    onProviderNotCharged: () => extra.onProviderNotCharged?.(),
    modes: config.modes,
    onAttempt: attempt => log(JSON.stringify(attempt)),
    onProviderReceipt: receipt => {
      limits.record(receipt);
      extra.onProviderReceipt?.(receipt);
      // One line per provider request: counts only, never prompts, outputs or credentials.
      log(JSON.stringify({ at: new Date().toISOString(), event: 'provider-request',
        ...('usage' in receipt ? { inputTokens: receipt.usage.inputTokens, outputTokens: receipt.usage.outputTokens } : { unreceipted: true }), totals: limits.snapshot() }));
    },
  });
}

/** Builds the HTTP server: health check, access control, model endpoints with usage limits, and the built front end. */
export function createProductionServer(config: ProductionConfig, log: (line: string) => void = line => process.stdout.write(line + '\n')): { server: Server; limits: UsageLimits } {
  const limits = new UsageLimits(config.limits);
  const headers = securityHeaders(config.allowedOrigins.every(origin => origin.startsWith('https:')));
  const ai = createModelHandler(config, limits, log);
  const server = createServer(async (req, res) => {
    const started = Date.now();
    const route = (req.url ?? '/').split('?')[0];
    res.once('finish', () => log(JSON.stringify({ at: new Date().toISOString(), method: req.method, path: route.startsWith('/api/') ? route : route.length > 80 ? route.slice(0, 80) : route, status: res.statusCode, ms: Date.now() - started })));
    try {
      if (route === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end('{"ok":true}'); return;
      }
      if (config.auth && !authorized(req, config.auth)) {
        res.writeHead(401, { 'www-authenticate': 'Basic realm="Touchline Lab", charset="UTF-8"', 'content-type': 'text/plain; charset=utf-8', ...headers }); res.end('Authentication required'); return;
      }
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      if (route.startsWith('/api/ai/')) {
        await ai(req, res, () => { res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"error":"Unknown endpoint."}'); });
        return;
      }
      await serveStatic(config, req, res, headers);
    } catch {
      if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', ...headers }); }
      res.end('Server error');
    }
  });
  // Response time is not capped here: Node's server.timeout is 0, and a model task answers only when the provider has (up to 180 s per provider
  // request, two requests with a correction). These cap how long a client may take to SEND a request, and keep idle connections open longer than a
  // reverse proxy keeps its own, so the proxy never reuses a connection this server has just closed (Node's default is 5 s).
  server.requestTimeout = 200_000;
  server.keepAliveTimeout = 75_000;
  server.headersTimeout = 80_000;      // must exceed keepAliveTimeout
  return { server, limits };
}

/**
 * Stop accepting connections, close idle ones, wait for running requests to finish, then exit. Exits anyway after `graceMs`.
 * This is a BOUNDED wait, not a guarantee: a model task still running when the grace ends, and any task cut off by a crash, a kill or a host
 * restart, loses its answer although the provider has already billed for it. Deploy, restart, rotate secrets and stop only while no generation is active.
 */
export function drainAndExit(server: Server, graceMs: number, exit: (code: number) => void = code => process.exit(code), log: (line: string) => void = line => process.stdout.write(line + '\n')) {
  let finished = false;
  // A connection that finishes its request during the drain turns idle (keep-alive) and would otherwise hold the server open until the grace ends.
  const sweep = setInterval(() => server.closeIdleConnections(), 200);
  const done = (code: number, why: string) => { if (finished) return; finished = true; clearInterval(sweep); log(JSON.stringify({ at: new Date().toISOString(), event: 'shutdown', why })); exit(code); };
  server.close(() => done(0, 'drained'));
  server.closeIdleConnections();
  setTimeout(() => done(0, `grace of ${graceMs} ms elapsed with requests still running`), graceMs).unref();
}

function main() {
  let config: ProductionConfig;
  try { config = loadConfig(process.env); }
  catch (error) { process.stderr.write(`Configuration error: ${(error as Error).message}\n`); process.exit(1); }
  const { server } = createProductionServer(config);
  server.listen(config.port, config.host, () => process.stdout.write(`Touchline Lab listening on ${config.host}:${config.port}\n`));
  const stop = () => drainAndExit(server, config.shutdownGraceMs);
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
