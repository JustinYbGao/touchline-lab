// Production smoke test. Lifecycle, in order: start the BUILT server (dist-server + dist) as a child process on a random loopback port with
// fake credentials, drive it with isolated headless-Chromium contexts, then stop it and check that it released its port.
// It never starts Vite. Requires: npm run build && npm run build:server. The provider key is a fake string.
import fs from 'node:fs';
import { check, finish, launch, OUT } from './lib.mjs';
import { portOpen, startBuiltServer as startServer } from './prod-server.mjs';
import { measureRerun, rerunVerdict, traceWorkers } from './worker-trace.mjs';

const FAKE_KEY = 'sk-smoke-test-not-a-real-key';
const PASSWORD = 'smoke-test-password';
const startBuiltServer = () => startServer({ key: FAKE_KEY, password: PASSWORD });

const server = await startBuiltServer();
const { origin } = server;
try {
  check('health check answers without credentials', (await fetch(origin + '/healthz').then(r => r.status).catch(() => 0)) === 200);
  check('app and model endpoints demand credentials', (await fetch(origin + '/').then(r => r.status)) === 401 && (await fetch(origin + '/api/ai/status').then(r => r.status)) === 401);

  /** A fresh isolated context on the production server with the worker trace installed, parked on the test bench of the recorded example. */
  async function benchContext() {
    const session = await launch({ httpCredentials: { username: 'coach', password: PASSWORD }, baseURL: origin });
    session.violations = []; session.leaked = [];
    session.page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) session.violations.push(m.text().slice(0, 160)); });
    session.page.on('response', async r => { const type = r.headers()['content-type'] ?? ''; if (/text|json|javascript/.test(type) && (await r.text().catch(() => '')).includes(FAKE_KEY)) session.leaked.push(r.url()); });
    await session.page.addInitScript(traceWorkers);
    await session.page.goto(origin + '/'); await session.page.waitForTimeout(800);
    await session.page.getByRole('button', { name: /Try a complete example/ }).click();
    await session.page.waitForSelector('.workflow-next', { timeout: 20000 });
    await session.page.goto(origin + '/#compare'); await session.page.waitForSelector('.tactical-suite-metrics', { timeout: 30000 });
    return session;
  }

  const main = await benchContext();
  check('built app renders the recorded example from the production server', (await main.page.locator('.coach-option').count()) === 3);
  const before = await main.page.evaluate(() => window.__workerTrace.posts.length);
  const rerun = await measureRerun(main.page);
  console.log('RERUN', JSON.stringify(rerun));
  check('explicit Run test suite starts exactly one new worker job', rerun.jobStarts === 1 && rerun.startedIds.length === 1, `${before} earlier job(s) in this page, ${rerun.jobStarts} new`);
  check('the worker reports progress and its completion is delivered to the app', rerun.progressMessages > 0 && rerun.completionDelivered, `${rerun.progressMessages} progress message(s)`);
  check('the app applies it: finished notice appears only after the click, and the busy state ends', rerun.applied && !rerun.noticeBeforeClick && rerun.busyEnded);
  check('verdict: a genuine new computation', rerunVerdict(rerun));
  await main.page.getByRole('button', { name: /Play replay/ }).click(); await main.page.waitForTimeout(900);
  check('replay plays', !/^0\.0 \//.test(await main.page.locator('.coach-playback output').innerText()));
  check('model status endpoint answers for a signed-in browser', (await main.page.evaluate(() => fetch('/api/ai/status').then(r => r.status))) === 200);
  const csp = await main.page.evaluate(() => fetch('/').then(r => r.headers.get('content-security-policy')));
  check('Content-Security-Policy is sent', /default-src 'self'/.test(csp ?? ''));
  check(`no Content-Security-Policy violations (${main.violations.length})`, main.violations.length === 0, main.violations[0]);
  check('the provider key never appears in any text response', main.leaked.length === 0, main.leaked[0]);
  check('no page errors', main.errors.length === 0, main.errors[0]);
  await main.page.screenshot({ path: `${OUT}/13-production-rerun-applied.png` });
  await main.browser.close();

  // Negative controls, each in its own fresh context. The check must FAIL (rerunVerdict false); a control "passes" when it detects the fault.
  const swallowed = await benchContext();
  const noCompletion = await measureRerun(swallowed.page, { suppressCompletions: true, timeout: 8000 });
  console.log('CONTROL suppressed completion', JSON.stringify(noCompletion));
  check('control (completion swallowed): the job really started and its completion arrived, but the verdict rejects the run', noCompletion.jobStarts === 1 && noCompletion.completionArrived && !noCompletion.completionDelivered && !rerunVerdict(noCompletion));
  check('control (completion swallowed): the old check would still have passed (the stale count is on screen)', noCompletion.staleCountVisible && !noCompletion.applied && !noCompletion.busyEnded);
  await swallowed.page.screenshot({ path: `${OUT}/14-production-rerun-control-completion-swallowed.png` });
  await swallowed.browser.close();

  const blocked = await benchContext();
  const noStart = await measureRerun(blocked.page, { preventStart: true, timeout: 8000 });
  console.log('CONTROL prevented start', JSON.stringify(noStart));
  check('control (job never started): the click posted a job that was blocked, nothing arrived, and the verdict rejects the run', noStart.jobStarts === 1 && noStart.startedIds.length === 0 && !noStart.completionArrived && !rerunVerdict(noStart));
  check('control (job never started): the stale count is still visible, so a count-based check would have passed', noStart.staleCountVisible);
  await blocked.browser.close();

  check('server log lines contain no credentials', !server.logs.join('').includes(PASSWORD) && !server.logs.join('').includes(FAKE_KEY));
} finally {
  const code = await server.stop();
  check(`built server stops on SIGTERM (exit ${code}) and releases its port`, (code === 0 || code === null) && !(await portOpen(server.port)));
}
await finish();
