import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(path.resolve('.qa-tools/') + '/');
const { chromium } = require('playwright-core');

export const OUT = process.env.QA_OUT ?? 'docs/kiro-screenshots';
fs.mkdirSync(OUT, { recursive: true });

// The development app is started only by scripts that ask for it, so a production-only run never starts Vite.
let own;
let devBase;
/** Starts one bounded Vite instance on a random loopback port (closed by finish()) and returns its base URL. QA_URL reuses a server you already run. */
export async function startDevApp() {
  if (devBase) return devBase;
  if (process.env.QA_URL) return (devBase = process.env.QA_URL);
  const { createServer } = await import('vite');
  own = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
  await own.listen();
  return (devBase = `http://127.0.0.1:${own.httpServer.address().port}/`);
}
export const stopApp = async () => { await own?.close(); own = undefined; };

const cache = `${os.homedir()}/Library/Caches/ms-playwright`;
const guess = fs.existsSync(cache) ? fs.readdirSync(cache).filter(n => n.startsWith('chromium_headless_shell')).sort().reverse()
  .map(n => `${cache}/${n}/chrome-headless-shell-mac-arm64/chrome-headless-shell`).find(fs.existsSync) : undefined;
const results = [];
export function check(name, ok, detail = '') { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); }
export async function finish() { const bad = results.filter(r => !r.ok).length; console.log(`\n${results.length - bad}/${results.length} checks passed`); process.exitCode = bad ? 1 : 0; await stopApp(); }
export async function launch(opts = {}) {
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM ?? guess });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { browser, context, page, errors };
}
/** Loads the recorded example in the development app. Requires startDevApp() first. */
export async function loadExample(page) {
  if (!devBase) throw new Error('Call startDevApp() before loadExample().');
  await page.goto(devBase); await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Try a complete example/ }).click();
  await page.waitForSelector('.workflow-next', { timeout: 15000 });
}
