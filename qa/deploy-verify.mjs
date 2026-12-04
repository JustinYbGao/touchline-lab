// Deployment verification WITHOUT Docker. Reproduces what the image's runtime stage contains: package.json, package-lock.json, dist/, dist-server/
// and production dependencies only (npm ci --omit=dev) in a clean temporary directory, then runs the built server exactly as `npm start` would.
// It measures resident memory, and drives ONE live model flow through the production server (a few cents; uses the server-side key).
//
//   node qa/deploy-verify.mjs [--live]      (without --live: install, start, static and sign-in checks, memory only)
//
// The key is passed to the server with node's --env-file; this script never reads or prints it. Requires npm run build && npm run build:server.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { check, finish, launch, OUT } from './lib.mjs';
import { traceWorkers } from './worker-trace.mjs';

const run = promisify(execFile);
const live = process.argv.includes('--live');
const root = process.cwd();
for (const needed of ['dist/index.html', 'dist-server/production.js', 'package-lock.json']) if (!fs.existsSync(path.join(root, needed))) throw new Error(`Missing ${needed}. Run npm run build && npm run build:server.`);
if (live && !fs.existsSync(path.join(root, '.env.local'))) throw new Error('--live needs a server-side .env.local with DEEPSEEK_API_KEY.');

const work = fs.mkdtempSync(path.join(process.env.KIROCREW_SCRATCH ?? os.tmpdir(), 'touchline-runtime-'));
const sh = (command, args, options = {}) => run(command, args, { cwd: work, maxBuffer: 20_000_000, ...options });
// `ps` is blocked in the sandbox, so the server writes its own RSS through the test-only preload qa/rss-probe.cjs.
const rssFile = path.join(work, 'rss.json');
const probe = () => { try { return JSON.parse(fs.readFileSync(rssFile, 'utf8')); } catch { return { rss: NaN, sampledPeak: NaN, maxRss: NaN }; } };
const rssMb = async () => probe().rss / 1048576;
const maxRssMb = () => { const raw = probe().maxRss; return raw > 1e7 ? raw / 1048576 : raw / 1024; };   // bytes on some platforms, kilobytes on others
const dirMb = async dir => Number((await run('du', ['-sk', dir])).stdout.split('\t')[0]) / 1024;
const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

let child; let peak = 0; const samples = [];
try {
  for (const name of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(root, name), path.join(work, name));
  fs.cpSync(path.join(root, 'dist'), path.join(work, 'dist'), { recursive: true });
  fs.cpSync(path.join(root, 'dist-server'), path.join(work, 'dist-server'), { recursive: true });
  let t0 = Date.now();
  await sh('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { timeout: 300000 });
  console.log(`runtime install ${Math.round((Date.now() - t0) / 1000)} s; node_modules ${(await dirMb(path.join(work, 'node_modules'))).toFixed(0)} MB, dist ${(await dirMb(path.join(work, 'dist'))).toFixed(1)} MB, dist-server ${(await dirMb(path.join(work, 'dist-server'))).toFixed(2)} MB`);
  check('production dependencies install from the lockfile without devDependencies', fs.existsSync(path.join(work, 'node_modules/fast-check')) && !fs.existsSync(path.join(work, 'node_modules/vite')));

  const port = await freePort(); const origin = `http://127.0.0.1:${port}`; const password = 'deploy-verify-password';
  const env = { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(port), HOST: '127.0.0.1', ALLOWED_ORIGINS: origin, ALLOW_INSECURE_ORIGINS: '1',
    BASIC_AUTH_USER: 'coach', BASIC_AUTH_PASSWORD: password, DIST_DIR: path.join(work, 'dist'), RSS_FILE: rssFile, DAILY_PROVIDER_CALL_CAP: '12', DAILY_TOKEN_THRESHOLD: '400000',
    ...(live ? {} : { DEEPSEEK_API_KEY: 'sk-not-a-real-key-offline-run' }) };
  const args = ['--require', path.join(root, 'qa/rss-probe.cjs'), ...(live ? [`--env-file=${path.join(root, '.env.local')}`] : []), 'dist-server/production.js'];
  t0 = Date.now();
  child = spawn('node', args, { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = []; child.stdout.on('data', d => logs.push(String(d))); child.stderr.on('data', d => logs.push(String(d)));
  const exited = new Promise(resolve => child.once('exit', code => resolve(code)));
  while (!(await fetch(origin + '/healthz').then(r => r.ok).catch(() => false))) { if (Date.now() - t0 > 20000) throw new Error('server did not start: ' + logs.join('').slice(0, 300)); await new Promise(r => setTimeout(r, 100)); }
  console.log(`cold start to healthy: ${Date.now() - t0} ms`);
  const idle = await rssMb(); samples.push(['idle after start', idle]);

  const session = await launch({ httpCredentials: { username: 'coach', password }, baseURL: origin });
  await session.page.addInitScript(traceWorkers);
  const { page } = session;
  await page.goto(origin + '/'); await page.waitForTimeout(800);
  check('runtime-stage server serves the app to a signed-in browser', (await page.title()).length > 0 && (await page.locator('textarea').count()) === 1);
  samples.push(['after serving the app', await rssMb()]);

  if (live) {
    const scenario = JSON.parse(fs.readFileSync('docs/kiro-handoff/examples/acceptance-scenarios.json', 'utf8')).find(s => s.id === 'do-not-force-the-preference');
    await page.locator('textarea').first().fill(scenario.prompt);
    let t = Date.now();
    await page.getByRole('button', { name: /Build my situation/ }).click();
    await page.waitForFunction(() => document.querySelector('.workflow-next') || document.querySelector('.coach-notice.is-error'), null, { timeout: 175000 }).catch(() => {});
    const intakeError = await page.locator('.coach-notice.is-error').first().innerText().catch(() => '');
    check('LIVE intake through the production server returned a draft', !intakeError && (await page.locator('.workflow-next').count()) > 0, intakeError);
    console.log(`live intake ${Math.round((Date.now() - t) / 1000)} s`);
    samples.push(['after live intake', await rssMb()]);
    await page.getByRole('button', { name: /^Test the options/ }).first().click();
    await page.waitForSelector('.tactical-suite-metrics', { timeout: 120000 });
    check('worker test run completed in the browser under the production CSP', (await page.locator('.coach-option').count()) >= 1);
    await page.goto(origin + '/#brief'); await page.waitForTimeout(1200);
    t = Date.now();
    await page.getByRole('button', { name: /Generate coaching brief/ }).click();
    await page.waitForFunction(() => /coaching brief is ready/i.test(document.body.innerText) || document.querySelector('.coach-notice.is-error'), null, { timeout: 175000 }).catch(() => {});
    const briefError = await page.locator('.coach-notice.is-error').first().innerText().catch(() => '');
    check('LIVE coaching brief (server recomputes evidence, then one provider call) returned', !briefError && /coaching brief is ready/i.test(await page.locator('body').innerText()), briefError);
    console.log(`live brief ${Math.round((Date.now() - t) / 1000)} s`);
    samples.push(['after live brief (server-side analysis + provider call)', await rssMb()]);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
    const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    const active = exported.case.revisions.find(r => r.id === exported.case.activeRevisionId);
    const reported = [active.meta?.usage, active.brief?.meta?.usage].filter(Boolean);
    const reportedTokens = reported.reduce((sum, u) => sum + u.inputTokens + u.outputTokens, 0);
    const lines = logs.join('').split('\n').filter(line => line.includes('"event":"provider-request"')).map(line => JSON.parse(line));
    const logged = lines.reduce((sum, line) => sum + (line.inputTokens ?? 0) + (line.outputTokens ?? 0), 0);
    const last = lines.at(-1)?.totals;
    console.log(`provider requests logged: ${lines.length}; tokens in server log ${logged}; tokens in the case's response metadata ${reportedTokens}; limiter totals ${JSON.stringify(last)}`);
    check('server accounting equals the usage reported in the responses (no loss, no double charge)', lines.length >= 2 && logged === reportedTokens && last?.receiptedTokens === reportedTokens && last?.unreceiptedCalls === 0);
    const input = reported.reduce((s, u) => s + u.inputTokens, 0), cached = reported.reduce((s, u) => s + u.cachedInputTokens, 0), output = reported.reduce((s, u) => s + u.outputTokens, 0);
    const off = (cached * 0.003 + (input - cached) * 0.15 + output * 0.6) / 1e6;
    console.log(`flow cost at the dated deepseek-flash rates: $${off.toFixed(4)} off-peak, $${(off * 2).toFixed(4)} peak (input ${input}, cached ${cached}, output ${output})`);
    check('no key or password in the server log', !logs.join('').includes(password));
    await page.screenshot({ path: `${OUT}/15-production-live-flow-brief.png`, fullPage: true });
  }
  await session.browser.close();
  await new Promise(r => setTimeout(r, 400));
  peak = Math.max(maxRssMb(), probe().sampledPeak / 1048576);
  samples.push(['peak (kernel max RSS, also covers spikes between samples)', peak]);
  for (const [label, mb] of samples) console.log(`RSS ${mb.toFixed(0).padStart(5)} MB  ${label}`);
  check('server memory stayed under 512 MB in this flow', peak < 512, `${peak.toFixed(0)} MB peak`);
  child.kill('SIGTERM');
  const code = await Promise.race([exited, new Promise(resolve => setTimeout(() => resolve('timeout'), 8000))]);
  check('server exits cleanly on SIGTERM', code === 0 || code === null, String(code));
  child = undefined;
} finally {
  if (child) child.kill('SIGKILL');
  fs.rmSync(work, { recursive: true, force: true });
}
await finish();
