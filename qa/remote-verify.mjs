// Release verification for a deployed (or locally started) Touchline Lab server. TOKEN-FREE by default: nothing here reaches the model provider.
//
//   JUDGE_USER=judge JUDGE_PASSWORD=... node qa/remote-verify.mjs https://<hostname>            verify a deployment (run only after the owner authorizes the release)
//   node qa/remote-verify.mjs --local                                                            self-test against the built server on loopback (no tokens)
//
// Options: --live (also run ONE situation -> tests -> brief flow through the host; costs a few cents; needs the server's real key, so remote only),
//          EXPECT_RATE_LIMIT=6 (the RATE_LIMIT_PER_MINUTE you deployed), EXPECT_LIMIT_CHECK=0 (skip the rate-limit exhaustion check),
//          DIRECT_IP=<server ip> (also check that the bare IP does not serve the app), PORT_CHECK=0 (skip the check that the app port is closed from outside).
// The password is read from the environment and never printed. The rate-limit check uses the shared per-minute bucket for about a minute.
import https from 'node:https';
import http from 'node:http';
import net from 'node:net';
import { check, finish, launch, OUT } from './lib.mjs';
import { startBuiltServer } from './prod-server.mjs';
import { waitForLiveResult } from './live-wait.mjs';
import { measureRerun, rerunVerdict, traceWorkers } from './worker-trace.mjs';

const args = process.argv.slice(2);
const local = args.includes('--local');
const live = args.includes('--live');
let origin = args.find(arg => /^https?:\/\//.test(arg));
let user = process.env.JUDGE_USER ?? 'judge';
let password = process.env.JUDGE_PASSWORD;
let server;
if (local) {
  user = 'judge'; password = 'local-self-test-password';
  server = await startBuiltServer({ user, password, env: { RATE_LIMIT_PER_MINUTE: '6', DAILY_PROVIDER_CALL_CAP: '12', DAILY_TOKEN_THRESHOLD: '100000' } });
  origin = server.origin;
}
if (!origin) throw new Error('Give the public origin, e.g. https://<hostname>, or use --local.');
if (!password) throw new Error('Set JUDGE_PASSWORD (and JUDGE_USER if it is not "judge") in the environment.');
const url = new URL(origin);
const secure = url.protocol === 'https:';
const lib = secure ? https : http;
const auth = (u = user, p = password) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
const expectedLimit = Number(process.env.EXPECT_RATE_LIMIT ?? 6);

/** One request, returns status, headers and text. `headers.host`/`origin` can be overridden to test the origin policy. */
function call(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = lib.request({ host: url.hostname, port: url.port || (secure ? 443 : 80), path, method, headers }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', chunk => { text += chunk; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on('error', reject); req.end(body);
  });
}
/** True if a TCP connection to host:port succeeds within `ms`. A refusal, a reset and a silent drop (timeout) all count as closed. */
const portIsOpen = (host, port, ms = 6000) => new Promise(resolve => {
  const socket = net.connect({ host, port });
  const done = value => { socket.destroy(); resolve(value); };
  socket.setTimeout(ms, () => done(false)); socket.once('connect', () => done(true)); socket.once('error', () => done(false));
});
const json = (extra = {}) => ({ 'content-type': 'application/json', authorization: auth(), origin, ...extra });
const badPrompt = JSON.stringify({ prompt: '' });          // refused before any provider call, so it costs nothing

try {
  // --- reachability, redirect and access control
  const health = await call('/healthz');
  check('health check answers 200 {"ok":true} without credentials', health.status === 200 && health.text === '{"ok":true}');
  if (secure) {
    const redirect = await new Promise((resolve, reject) => http.get({ host: url.hostname, path: '/', headers: {} }, res => { res.resume(); resolve({ status: res.statusCode, location: res.headers.location }); }).on('error', reject));
    check(`plain HTTP is redirected to HTTPS (${redirect.status} ${redirect.location ?? ''})`, [301, 302, 307, 308].includes(redirect.status ?? 0) && /^https:\/\//.test(redirect.location ?? ''));
  } else console.log('SKIP  plain-HTTP redirect: the local server has no proxy in front');
  const anon = await call('/');
  check('the app without credentials is 401 with a Basic challenge', anon.status === 401 && /Basic/.test(String(anon.headers['www-authenticate'])));
  check('a wrong password is 401', (await call('/', { headers: { authorization: auth(user, password + 'x') } })).status === 401);
  check('a wrong user name is 401', (await call('/', { headers: { authorization: auth(user + 'x', password) } })).status === 401);
  check('the model endpoints without credentials are 401', (await call('/api/ai/status')).status === 401 && (await call('/api/ai/generate', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: badPrompt })).status === 401);
  check('a wrong password cannot reach the model endpoints either', (await call('/api/ai/generate', { method: 'POST', headers: json({ authorization: auth(user, 'wrong-password-123') }), body: badPrompt })).status === 401);
  const page = await call('/', { headers: { authorization: auth() } });
  check('the judge credentials reach the app, with CSP and nosniff', page.status === 200 && /default-src 'self'/.test(String(page.headers['content-security-policy'])) && page.headers['x-content-type-options'] === 'nosniff');
  if (secure) check('HSTS is sent over HTTPS', !!page.headers['strict-transport-security']);

  // --- exposure: only the web entry point is public
  if (local) {
    // The helper cannot be exercised against a real firewall here, so prove that it tells an open port from a closed one on loopback.
    const free = await new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
    check('self-test of the port probe: it sees the open server port and a closed one', (await portIsOpen('127.0.0.1', Number(url.port))) === true && (await portIsOpen('127.0.0.1', free, 2000)) === false);
    console.log('SKIP  app-port exposure and direct-IP checks: they need the real host and its firewall');
  } else {
    if (process.env.PORT_CHECK !== '0') check('the application port 8080 is not reachable from outside (refused or dropped)', !(await portIsOpen(url.hostname, 8080)));
    if (process.env.DIRECT_IP) {
      const bare = await call('/', { headers: { host: process.env.DIRECT_IP } }).catch(() => ({ status: 0, text: '' }));
      const viaIp = await new Promise(resolve => http.get({ host: process.env.DIRECT_IP, path: '/', timeout: 8000 }, res => { let text = ''; res.setEncoding('utf8'); res.on('data', c => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, text })); }).on('error', () => resolve({ status: 0, text: '' })).on('timeout', function () { this.destroy(); }));
      check(`the bare IP does not serve the app over HTTP (status ${viaIp.status})`, viaIp.status !== 200 && !/Touchline|<title>/i.test(viaIp.text) && !/Touchline/i.test(bare.text));
    }
  }

  // --- origin policy (refused before any provider work)
  const foreign = await call('/api/ai/generate', { method: 'POST', headers: json({ origin: 'https://evil.example' }), body: badPrompt });
  check('a model request with a foreign Origin is 403', foreign.status === 403);
  const foreignHost = await call('/api/ai/generate', { method: 'POST', headers: json({ host: 'attacker.example' }), body: badPrompt });
  check('a model request for another Host is refused (403, or by the proxy: Caddy answers an unknown host itself)', [403, 404, 421, 502, 503].includes(foreignHost.status) || foreignHost.status === 0);
  check('no response above contains the provider key', ![health, anon, page, foreign].some(item => /sk-[A-Za-z0-9]{16,}/.test(item.text)));

  // --- busy guard, token-free: a request that announces a body and never sends it holds the single model slot
  const holder = lib.request({ host: url.hostname, port: url.port || (secure ? 443 : 80), path: '/api/ai/generate', method: 'POST', headers: { ...json(), 'content-length': '5000' } });
  holder.on('error', () => {}); holder.write('{"prompt":'); await new Promise(resolve => setTimeout(resolve, 600));
  const second = await call('/api/ai/generate', { method: 'POST', headers: json(), body: JSON.stringify({ prompt: 'Our #6 is pressed centrally and must decide quickly.' }) });
  check('while one model task is running a second one gets the busy response (409), without calling the provider', second.status === 409 && /still running/.test(second.text));
  holder.destroy(); await new Promise(resolve => setTimeout(resolve, 600));
  const freed = await call('/api/ai/generate', { method: 'POST', headers: json(), body: badPrompt });
  check('the slot is released when that request goes away (the next one reaches normal validation: 400)', freed.status === 400);

  // --- browser: recorded example, freshly observed worker run, no CSP violations
  const browser = await launch({ httpCredentials: { username: user, password }, baseURL: origin });
  const violations = []; browser.page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text().slice(0, 160)); });
  await browser.page.addInitScript(traceWorkers);
  await browser.page.goto(origin + '/'); await browser.page.waitForTimeout(800);
  await browser.page.getByRole('button', { name: /Try a complete example/ }).click();
  await browser.page.waitForSelector('.workflow-next', { timeout: 30000 });
  await browser.page.goto(origin + '/#compare'); await browser.page.waitForSelector('.tactical-suite-metrics', { timeout: 30000 });
  check('the recorded example opens on the host with its three options', (await browser.page.locator('.coach-option').count()) === 3);
  const rerun = await measureRerun(browser.page);
  check('an explicit Run test suite starts one new worker job and its completion is applied', rerunVerdict(rerun), JSON.stringify({ starts: rerun.jobStarts, completion: rerun.completionDelivered, applied: rerun.applied }));
  check(`no Content-Security-Policy violations (${violations.length})`, violations.length === 0, violations[0]);
  check('no page errors', browser.errors.length === 0, browser.errors[0]);
  await browser.page.screenshot({ path: `${OUT}/16-${local ? 'local' : 'remote'}-verify-compare.png` });

  // --- optional ONE live flow through the host (remote only: it needs the server's real key)
  if (live) {
    if (local) throw new Error('--live needs a real deployment: the local self-test uses a fake key.');
    const flow = browser.page;
    await flow.goto(origin + '/'); await flow.waitForTimeout(800);
    await flow.getByRole('button', { name: /New analysis/ }).click().catch(() => {});
    await flow.locator('textarea').first().fill('Our #6 receives centrally around x=52, y=34 facing his own goal. An opponent presses from his right shoulder, #8 offers a passing angle ahead, and #4 supports behind. We want to retain possession and learn when to turn, bounce the ball back or find a third player. We have 6 outfield players, no goalkeepers and 12 minutes.');
    let t = Date.now();
    await flow.getByRole('button', { name: /Build my situation/ }).click();
    const intake = await waitForLiveResult(flow, () => document.querySelector('.workflow-next') || document.querySelector('.coach-notice.is-error'));
    check(`LIVE situation through the host (${Math.round((Date.now() - t) / 1000)} s)`, intake.ok && (await flow.locator('.workflow-next').count()) > 0, intake.error);
    await flow.getByRole('button', { name: /^Test the options/ }).first().click();
    await flow.waitForSelector('.tactical-suite-metrics', { timeout: 120000 });
    await flow.goto(origin + '/#brief'); await flow.waitForTimeout(1200);
    t = Date.now();
    await flow.getByRole('button', { name: /Generate coaching brief/ }).click();
    const brief = await waitForLiveResult(flow, () => /coaching brief is ready/i.test(document.body.innerText) || document.querySelector('.coach-notice.is-error'));
    check(`LIVE coaching brief through the host (${Math.round((Date.now() - t) / 1000)} s)`, brief.ok && /coaching brief is ready/i.test(await flow.locator('body').innerText()), brief.error);
    console.log('Compare the token totals in `docker compose logs touchline` on the server (one "provider-request" line per provider call) with the usage in the exported case.');
  }
  await browser.browser.close();

  // --- request throttle, token-free; forged proxy headers must not mint new buckets while TRUST_PROXY=0. Last, because it uses the minute's budget.
  if (process.env.EXPECT_LIMIT_CHECK !== '0') {
    await new Promise(resolve => setTimeout(resolve, 61_000));          // let the earlier requests leave the rolling minute
    const statuses = [];
    for (let i = 0; i < expectedLimit + 2; i++) statuses.push(await call('/api/ai/generate', { method: 'POST', headers: json({ 'x-forwarded-for': `203.0.113.${i + 1}`, 'x-real-ip': `198.51.100.${i + 1}`, forwarded: `for=192.0.2.${i + 1}` }), body: badPrompt }));
    const firstRefused = statuses.findIndex(item => item.status === 429);
    check(`the throttle refuses request ${expectedLimit + 1} within a minute with 429 and Retry-After, and forged X-Forwarded-For, X-Real-IP or Forwarded values do not evade it`,
      firstRefused === expectedLimit && Number(statuses[firstRefused].headers['retry-after']) > 0, `statuses ${statuses.map(item => item.status).join(',')}`);
  }
} finally {
  if (server) {
    const code = await server.stop();
    check(`self-test server stops cleanly (exit ${code})`, code === 0 || code === null);
  }
}
await finish();
