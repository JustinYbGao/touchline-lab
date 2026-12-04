// Opt-in single coaching flow (intake -> revise -> brief -> training). The work is in qa/flow-run.ts; this file only reads the environment.
//
//   FLOW=dry npx vitest run qa/judge-flow.test.ts
//       Provider stubbed (qa/flow-stub.ts), a stub input, a temporary directory (or FLOW_OUT_DIR). Proves the harness; NO speed or quality claim.
//
//   FLOW=live FLOW_RUN_ID=<new-id> FLOW_MAX_ATTEMPTS=<n> FLOW_MAX_TOKENS=<n> npx vitest run qa/judge-flow.test.ts
//       PAID. The key comes from .env.local and is never printed. All four values are required. Evidence goes to docs/evidence/kiro/flow/<run id>/ and the run refuses to
//       start if that directory exists (no resume, no second allowance). FLOW_MAX_ATTEMPTS counts every request sent to the provider: corrections and rejected requests included.
// Without FLOW the whole file is skipped, so `npm test` never calls the provider.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runFlow } from './flow-run';
import { flowStub, stubInput } from './flow-stub';

const MODE = process.env.FLOW;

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

describe.skipIf(!MODE)(`single coaching flow (${MODE})`, () => {
  it('runs the four steps once and keeps every result as it is produced', async () => {
    if (MODE === 'live') {
      const runId = process.env.FLOW_RUN_ID ?? '';
      if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(runId)) throw new Error('FLOW_RUN_ID is required for a live run: 3-41 lowercase letters, digits or hyphens, and new for every run.');
      const result = await runFlow({ mode: 'live', runId, outDir: path.join('docs/evidence/kiro/flow', runId), maxAttempts: positive('FLOW_MAX_ATTEMPTS'), maxTokens: positive('FLOW_MAX_TOKENS'), apiKey: liveKey() });
      expect(result.steps.length).toBe(4);
    } else {
      const outDir = process.env.FLOW_OUT_DIR ?? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-flow-dry-')), 'run');
      const stub = flowStub();
      const result = await runFlow({ mode: 'dry', runId: 'dry', outDir, maxAttempts: 5, maxTokens: 150_000, apiKey: 'sk-dry-run-not-a-key', provider: stub.provider, input: stubInput() });
      expect(result.steps.map(item => item.status)).toEqual(['delivered', 'delivered', 'delivered', 'delivered']);
      console.log(`dry flow evidence: ${outDir}`);
    }
  }, 3_600_000);
});
