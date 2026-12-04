// Emulates the Docker build stage WITHOUT Docker: copies the project into a clean directory using exactly the patterns in .dockerignore (simple names and
// path prefixes only; the file has no negation rules besides .env.example), then runs what the Dockerfile's build stage runs: npm ci, npm run build,
// npm run build:server. It proves the reduced build context still compiles. It does NOT prove the Dockerfile itself, Alpine, Node 22 or the image.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { stageContext } from './context-lib.mjs';
import { check, finish, launch } from './lib.mjs';
import { startBuiltServer } from './prod-server.mjs';

const run = promisify(execFile);
const root = process.cwd();
const work = fs.mkdtempSync(path.join(process.env.KIROCREW_SCRATCH ?? os.tmpdir(), 'touchline-context-'));
try {
  const { files, bytes } = stageContext(root, work);
  console.log(`build context: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
  check('the secrets file and local state are not in the context', !fs.existsSync(path.join(work, '.env.local')) && !fs.existsSync(path.join(work, 'node_modules')) && !fs.existsSync(path.join(work, '.git')));
  check('the files the type check imports are in the context', fs.existsSync(path.join(work, 'docs/kiro-handoff/review-evidence/2026-11-28-diagnostic-false-rejection.json')) && fs.existsSync(path.join(work, 'public/data/ai-example.json')) && fs.existsSync(path.join(work, 'deploy/docker-compose.yml')));
  check('the heavy folders are not', !fs.existsSync(path.join(work, 'docs/kiro-screenshots')) && !fs.existsSync(path.join(work, 'docs/evidence')) && !fs.existsSync(path.join(work, 'qa')));
  let t = Date.now();
  await run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: work, maxBuffer: 50_000_000, timeout: 600000 });
  console.log(`npm ci ${Math.round((Date.now() - t) / 1000)} s`);
  t = Date.now();
  const built = await run('npm', ['run', 'build'], { cwd: work, maxBuffer: 50_000_000, timeout: 600000 }).then(r => ({ ok: true, out: r.stdout }), e => ({ ok: false, out: String(e.stdout ?? '') + String(e.stderr ?? '') }));
  check(`npm run build (tsc -b, tsc server, vite build) succeeds on the reduced context (${Math.round((Date.now() - t) / 1000)} s)`, built.ok, built.ok ? '' : built.out.slice(-600));
  const server = await run('npm', ['run', 'build:server'], { cwd: work, maxBuffer: 50_000_000, timeout: 300000 }).then(r => ({ ok: true }), e => ({ ok: false, out: String(e.stdout ?? '') + String(e.stderr ?? '') }));
  check('npm run build:server succeeds', server.ok, server.ok ? '' : server.out.slice(-600));
  check('the build produced dist/index.html and dist-server/production.js', fs.existsSync(path.join(work, 'dist/index.html')) && fs.existsSync(path.join(work, 'dist-server/production.js')));
  // Packaging choice: the Metrica derivative is not in the context or in the built output, and the judge workflow's own data still is.
  check('the Metrica sample-data derivative and its importer are not in the context', !fs.existsSync(path.join(work, 'public/data/metrica-example.json')) && !fs.existsSync(path.join(work, 'scripts/import-metrica.mjs')));
  check('the built output has no Metrica file, and keeps the recorded examples the app loads', !fs.existsSync(path.join(work, 'dist/data/metrica-example.json')) && fs.existsSync(path.join(work, 'dist/data/ai-example.json')) && fs.existsSync(path.join(work, 'dist/data/player-development-example.json')));
  check('the public source intentionally omits Metrica data and its importer', !fs.existsSync(path.join(root, 'public/data/metrica-example.json')) && !fs.existsSync(path.join(root, 'scripts/import-metrica.mjs')));
  // Run that reduced build: the file is a 404, the legacy baseline still opens, and the judge workflow's recorded example still loads.
  const app = await startBuiltServer({ cwd: work });
  try {
    const credentials = 'Basic ' + Buffer.from('coach:smoke-test-password').toString('base64');
    check('the served app returns 404 for the omitted file', (await fetch(app.origin + '/data/metrica-example.json', { headers: { authorization: credentials } })).status === 404);
    const session = await launch({ httpCredentials: { username: 'coach', password: 'smoke-test-password' } });
    await session.page.goto(app.origin + '/?mode=baseline'); await session.page.waitForTimeout(1500);
    check('the legacy baseline opens without the file and without page errors', (await session.page.locator('body').innerText()).trim().length > 50 && session.errors.length === 0, session.errors[0]);
    await session.page.goto(app.origin + '/'); await session.page.waitForTimeout(800);
    await session.page.getByRole('button', { name: /Try a complete example/ }).click();
    await session.page.waitForSelector('.workflow-next', { timeout: 20000 });
    check('the recorded example still loads in the reduced build', (await session.page.locator('.coach-option, .workflow-next').count()) > 0 && session.errors.length === 0, session.errors[0]);
    await session.browser.close();
  } finally { await app.stop(); }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
await finish();
