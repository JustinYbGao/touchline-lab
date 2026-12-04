// Release-verification checks that need no browser, no network and no real waiting.
//  1. The live-result deadline, with a scripted page on virtual time (the fake page "waits" by comparing numbers).
//  2. The documented source-restore sequence, run in a temporary directory.
// The directory test does NOT prove Docker image recovery; that stays a real-host check.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs helper without types
import { LIVE_RESULT_DEADLINE_MS, waitForLiveResult } from './live-wait.mjs';

type Outcome = { at: number; kind: 'result' | 'error' };
/** A page whose result (or error notice) appears at virtual time `at` ms. waitForFunction rejects like Playwright when the timeout is shorter. */
function scriptedPage({ at, kind }: Outcome) {
  return {
    waitForFunction: (_fn: unknown, _arg: unknown, opts: { timeout: number }) => at <= opts.timeout ? Promise.resolve() : Promise.reject(new Error('Timeout')),
    locator: () => ({ first: () => ({ innerText: () => kind === 'error' ? Promise.resolve('The model reply failed validation.') : Promise.reject(new Error('no element')) }) }),
  };
}

describe('live result deadline (virtual time)', () => {
  const OLD_DEADLINE = 280_000;
  const TWO_ATTEMPTS = 2 * 180_000;
  const CADDY_HEADER_TIMEOUT = 400_000;

  it('is finite and above the supported two-attempt duration and the proxy header timeout', () => {
    expect(Number.isFinite(LIVE_RESULT_DEADLINE_MS)).toBe(true);
    expect(LIVE_RESULT_DEADLINE_MS).toBeGreaterThan(TWO_ATTEMPTS);
    expect(LIVE_RESULT_DEADLINE_MS).toBeGreaterThan(CADDY_HEADER_TIMEOUT);
    const caddy = fs.readFileSync('deploy/Caddyfile.touchline', 'utf8');
    expect(caddy).toMatch(/response_header_timeout 400s/);
  });
  it('accepts a result at 340 s: after the old 280 s deadline, before the new one', async () => {
    const page = scriptedPage({ at: 340_000, kind: 'result' });
    expect((await waitForLiveResult(page, () => true, OLD_DEADLINE)).timedOut).toBe(true);   // the old constant would have failed it
    const verdict = await waitForLiveResult(page, () => true);
    expect(verdict).toMatchObject({ ok: true, timedOut: false });
  });
  it('fails a result that arrives after the deadline', async () => {
    const verdict = await waitForLiveResult(scriptedPage({ at: LIVE_RESULT_DEADLINE_MS + 1, kind: 'result' }), () => true);
    expect(verdict.ok).toBe(false);
    expect(verdict.timedOut).toBe(true);
  });
  it('fails an actual application error, even an early one', async () => {
    const verdict = await waitForLiveResult(scriptedPage({ at: 5_000, kind: 'error' }), () => true);
    expect(verdict).toMatchObject({ ok: false, timedOut: false });
    expect(verdict.error).toMatch(/failed validation/);
  });
  it('is the deadline used by both live waits in the verifier, with no leftover 280000 literal', () => {
    const source = fs.readFileSync('qa/remote-verify.mjs', 'utf8');
    expect(source.match(/waitForLiveResult\(/g)?.length).toBe(2);
    expect(source).not.toMatch(/280000|280_000/);
  });
});

describe('restoring the previous source into an empty directory (temporary fixture; not Docker)', () => {
  // The same commands as the rollback row in docs/DEPLOYMENT_PLAN.md, with a temp root instead of /opt/touchline.
  it('leaves no file that only the failed release had, and keeps the env file and the failed tree', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-rollback-'));
    try {
      const write = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
      // previous release archive
      const prev = path.join(root, 'prev-src');
      write(path.join(prev, 'package.json'), 'old'); write(path.join(prev, 'deploy/docker-compose.yml'), 'old');
      fs.mkdirSync(path.join(root, 'releases'));
      const archive = path.join(root, 'releases', 'previous.tar.gz');
      execFileSync('tar', ['-czf', archive, '-C', prev, '.']);
      // the failed release is what is on disk now: changed files plus one file only it has
      const app = path.join(root, 'app');
      write(path.join(app, 'package.json'), 'new'); write(path.join(app, 'deploy/docker-compose.yml'), 'new'); write(path.join(app, 'src/failed-release-only.ts'), 'x');
      write(path.join(root, 'touchline.env'), 'SECRET=kept');

      // documented sequence
      fs.mkdirSync(path.join(root, 'app.restore'));
      execFileSync('tar', ['-xzf', archive, '-C', path.join(root, 'app.restore')]);
      fs.renameSync(app, path.join(root, 'app.failed'));
      fs.renameSync(path.join(root, 'app.restore'), app);

      expect(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).toBe('old');
      expect(fs.existsSync(path.join(app, 'src/failed-release-only.ts'))).toBe(false);
      expect(fs.existsSync(path.join(root, 'app.failed/src/failed-release-only.ts'))).toBe(true);
      expect(fs.readFileSync(path.join(root, 'touchline.env'), 'utf8')).toBe('SECRET=kept');

      // negative control: extracting over the failed tree (the old instruction) keeps the new-only file
      const mixed = path.join(root, 'mixed');
      write(path.join(mixed, 'package.json'), 'new'); write(path.join(mixed, 'src/failed-release-only.ts'), 'x');
      execFileSync('tar', ['-xzf', archive, '-C', mixed]);
      expect(fs.existsSync(path.join(mixed, 'src/failed-release-only.ts'))).toBe(true);
    } finally { fs.rmSync(root, { recursive: true }); }
  });
  it('the deployment plan uses the empty-directory sequence and never extracts over the app tree', () => {
    const plan = fs.readFileSync('docs/DEPLOYMENT_PLAN.md', 'utf8');
    expect(plan).toMatch(/app\.restore/);
    expect(plan).toMatch(/--no-build/);
    expect(plan).not.toMatch(/extract the previous archive over/);
  });
});
