// Opt-in speed and quality comparison of the two thinking modes. The work is in qa/bench-run.ts; this file only reads the environment.
//
//   BENCH=dry npx vitest run qa/latency-bench.test.ts
//       Provider stubbed with the recorded live case. Writes to a temporary directory (or BENCH_OUT_DIR). Proves the harness; NO speed or quality claim.
//
//   BENCH=live BENCH_RUN_ID=<new-id> BENCH_MAX_CALLS=<n> BENCH_MAX_TOKENS=<n> [BENCH_CELLS=live-original:intake] [BENCH_RESUME=1] npx vitest run qa/latency-bench.test.ts
//       PAID. The key comes from .env.local and is never printed. Run id, call limit and token limit are all required. Evidence goes to
//       docs/evidence/kiro/bench/<run id>/ and is never overwritten. Before every provider request (corrections too) the gate reserves the request's real byte size plus
//       its max_tokens and sends nothing if that could pass BENCH_MAX_TOKENS. BENCH_CELLS limits the run to `cell` or `cell:task` entries (comma separated).
// Without BENCH the whole file is skipped, so `npm test` never calls the provider.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { recordedProvider, runBench } from './bench-run';

const MODE = process.env.BENCH;

function liveKey(): string {
  const line = fs.readFileSync('.env.local', 'utf8').split('\n').find(l => l.startsWith('DEEPSEEK_API_KEY='));
  const value = line?.slice('DEEPSEEK_API_KEY='.length).trim();
  if (!value) throw new Error('DEEPSEEK_API_KEY is missing from .env.local');
  return value;
}
const positive = (name: string) => {
  const value = Number(process.env[name]);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} is required for a live run (a positive whole number).`);
  return value;
};

describe.skipIf(!MODE)(`latency comparison (${MODE})`, () => {
  it('runs the selected cells serially and keeps every result as it is produced', async () => {
    const cells = process.env.BENCH_CELLS?.split(',').map(item => item.trim()).filter(Boolean);
    if (MODE === 'live') {
      const runId = process.env.BENCH_RUN_ID ?? '';
      if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(runId)) throw new Error('BENCH_RUN_ID is required for a live run: 3-41 lowercase letters, digits or hyphens, and new for every run.');
      const result = await runBench({ mode: 'live', runId, outDir: path.join('docs/evidence/kiro/bench', runId), maxCalls: positive('BENCH_MAX_CALLS'), maxTokens: positive('BENCH_MAX_TOKENS'),
        resume: process.env.BENCH_RESUME === '1', cells, apiKey: liveKey() });
      expect(result.cells.length + result.notRun.length).toBeGreaterThan(0);
    } else {
      const outDir = process.env.BENCH_OUT_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-bench-dry-'));
      const result = await runBench({ mode: 'dry', runId: 'dry', outDir, maxCalls: 99, maxTokens: 10_000_000, cells, apiKey: 'sk-dry-run-not-a-key', provider: recordedProvider() });
      expect(result.cells.every(cell => cell.delivered)).toBe(true);
      console.log(`dry run evidence: ${outDir}`);
    }
  }, 3_600_000);
});
