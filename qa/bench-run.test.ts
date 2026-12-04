// The comparison runner with a STUBBED provider: persistence, interruption, resume, the per-request budget gate and accounting. No network, no tokens.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_OUTPUT_TOKENS } from '../server/deepseek';
import { buildMatrix, isSelected, recordedProvider, runBench, type Spec } from './bench-run';

const dirs: string[] = [];
const tmp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-run-')); dirs.push(dir); return dir; };
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const counting = (inner: typeof fetch) => { const state = { calls: 0 }; const provider: typeof fetch = (url, init) => { state.calls++; return inner(url, init); }; return { state, provider }; };
const withoutUsage = (inner: typeof fetch): typeof fetch => async (url, init) => { const body = await (await inner(url, init)).json(); delete body.usage; return Response.json(body); };
/** A provider whose first answer is unusable ("{}") with a small receipt, so the one correction is wanted. */
const alwaysInvalid: typeof fetch = async () => Response.json({ model: 'deepseek-flash', choices: [{ finish_reason: 'stop', message: { content: '{}' } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } });

const base = (outDir: string, extra: Partial<Parameters<typeof runBench>[0]> = {}) => ({ mode: 'live' as const, runId: 'test-run', outDir, maxCalls: 20, maxTokens: 2_000_000,
  apiKey: 'sk-test-not-real', cells: ['live-original:intake'], provider: recordedProvider(), ...extra });
const matrixFor = (...names: string[]) => buildMatrix().filter(spec => names.includes(`${spec.cell}:${spec.task}`));

describe('cell selection', () => {
  it('accepts `cell` and `cell:task`, and an empty selection means everything', () => {
    const [intake, brief, training] = [buildMatrix()[0], buildMatrix()[3], buildMatrix()[4]];
    expect([intake, brief, training].map(spec => isSelected(spec, ['live-original:intake']))).toEqual([true, false, false]);
    expect([intake, brief, training].map(spec => isSelected(spec, ['frozen-live-case']))).toEqual([false, true, true]);
    expect(isSelected(intake, undefined)).toBe(true);
    expect(isSelected(intake, [])).toBe(true);
  });
  it('the first recommended experiment is exactly the live-original pair: two cells, both modes', async () => {
    const out = tmp();
    const { cells, notRun } = await runBench(base(out));
    expect(cells.map(c => `${c.cell}:${c.task}:${c.mode}`).sort()).toEqual(['live-original:intake:fast', 'live-original:intake:reasoning']);
    expect(notRun.every(item => item.reason.includes('not selected'))).toBe(true);
    expect(notRun).toHaveLength(4);
  });
});

describe('what is kept', () => {
  it('writes one cell file per finished cell holding the final business JSON, request digests and ledger entries, and no key or reasoning text', async () => {
    const out = tmp();
    await runBench(base(out));
    const files = fs.readdirSync(path.join(out, 'cells')).sort();
    expect(files).toEqual(['live-original.intake.fast.json', 'live-original.intake.reasoning.json']);
    const fast = read(path.join(out, 'cells', files[0]));
    expect(fast).toMatchObject({ status: 'delivered', mode: 'fast', httpStatus: 200, quality: 'pass', expected: 'session' });
    expect(fast.result.session.plans.length).toBeGreaterThanOrEqual(2);                 // the generated tactics themselves, so the result can be re-checked
    expect(fast.requests).toEqual([expect.objectContaining({ thinking: { type: 'disabled' }, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })]);
    expect(fast.ledger).toEqual([expect.objectContaining({ state: 'receipted', label: 'live-original:intake:fast' })]);
    for (const name of fs.readdirSync(out, { recursive: true, encoding: 'utf8' })) {
      const file = path.join(out, name);
      if (fs.statSync(file).isFile()) { const text = fs.readFileSync(file, 'utf8'); expect(text).not.toContain('sk-test-not-real'); expect(text).not.toContain('reasoning_content'); }
    }
    expect(read(path.join(out, 'manifest.json')).qualityRules).toMatch(/^v3-/);
    expect(read(path.join(out, 'manifest.json')).digests).toMatchObject({ inputs: expect.stringMatching(/^[0-9a-f]{64}$/), sources: expect.objectContaining({ 'server/prompts.ts': expect.any(String) }), config: expect.any(String) });
  });
  it('summary names completed, not-run and manual review, and reconciles the experiment ledger with the process counters', async () => {
    const out = tmp();
    await runBench(base(out));
    const summary = read(path.join(out, 'summary.json'));
    expect(summary.status).toBe('incomplete');
    expect(summary.cellFiles).toHaveLength(2);
    expect(summary.notRun.length).toBeGreaterThan(0);
    expect(summary.reconciliation.matches).toBe(true);
    expect(summary.manualReview.status).toBe('pending');
    // stub timings are a few milliseconds and vary from run to run, so the verdict may be either of these; it must never be 'met' while the manual review is pending
    // the automatic checks pass for both cells, but nobody has reviewed them: no reviewed-valid pair, and the verdict is pending, never met
    expect(summary.comparison[0]).toMatchObject({ task: 'intake', autoValidPairs: 1, validPairs: 0, verdict: 'pending-manual-review', meetsTarget: false });
    expect(summary.comparison[0].comparable.reductionPct).toBeNull();
  });
  it('a cell with no usable receipt is marked unknown and charged an estimate, never zero', async () => {
    const out = tmp();
    await runBench(base(out, { provider: withoutUsage(recordedProvider()) }));
    const cell = read(path.join(out, 'cells', 'live-original.intake.fast.json'));
    expect(cell.summaryCell.unreceiptedAttempts).toBe(1);
    expect(cell.summaryCell.estimatedTokens).toBeGreaterThan(MAX_OUTPUT_TOKENS);
    expect(cell.summaryCell.tokens).toEqual({ input: 0, output: 0, reasoning: 0 });
    const summary = read(path.join(out, 'summary.json'));
    expect(summary.budget.unreceiptedCalls).toBe(2);
    expect(summary.reconciliation.matches).toBe(true);
    expect(summary.comparison[0].fast.unreceiptedAttempts).toBe(1);
  });
});

describe('interruption and resume', () => {
  /** The second matrix entry blows up when its request body is built, as a crash between cells would. */
  const withExplodingSecondCell = (armed: { on: boolean }): Spec[] => {
    const [intake, brief] = matrixFor('live-original:intake', 'frozen-live-case:brief');
    const real = brief.body;
    return [intake, { ...brief, body: { toJSON: () => { if (armed.on) throw new Error('simulated interruption'); return real; } } }];
  };
  it('keeps the first cell and its cost when the next one fails, rejects a re-run, and a resume repeats nothing and replaces nothing', async () => {
    const out = tmp(); const armed = { on: false };
    const first = counting(recordedProvider());
    const matrix = withExplodingSecondCell(armed);
    // cells are fast/reasoning for intake, then the brief; arm the failure once the intake pair has run
    let intakeFinished = 0;
    const provider: typeof fetch = async (url, init) => { const reply = await first.provider(url, init); if (++intakeFinished === 2) armed.on = true; return reply; };
    await expect(runBench(base(out, { matrix, cells: undefined, provider }))).rejects.toThrow('simulated interruption');

    const cellDir = path.join(out, 'cells');
    const kept = fs.readdirSync(cellDir).sort();
    expect(kept).toEqual(expect.arrayContaining(['live-original.intake.fast.json', 'live-original.intake.reasoning.json']));
    expect(kept.find(name => name.startsWith('frozen-live-case.brief'))).toBeDefined();           // the failing cell is recorded too
    const failing = read(path.join(cellDir, kept.find(name => name.startsWith('frozen-live-case.brief'))!));
    expect(failing).toMatchObject({ status: 'error', error: 'simulated interruption' });
    const summary = read(path.join(out, 'summary.json'));
    expect(summary.status).toBe('interrupted');
    expect(summary.budget.usedTokens).toBeGreaterThan(0);                                         // the cost already incurred is still on record
    expect(summary.reconciliation.matches).toBe(true);
    const ledgerBefore = read(path.join(out, 'ledger.json')).calls.length;
    const hashes = Object.fromEntries(kept.map(name => [name, digest(path.join(cellDir, name))]));

    armed.on = false;
    await expect(runBench(base(out, { matrix, cells: undefined }))).rejects.toThrow(/already has evidence/);   // no silent second copy of the run

    armed.on = false;
    const second = counting(recordedProvider());
    const resumed = await runBench(base(out, { matrix: withExplodingSecondCell(armed), cells: undefined, provider: second.provider, resume: true }));
    expect(resumed.cells.length).toBeGreaterThanOrEqual(2);
    expect(read(path.join(out, 'ledger.json')).calls.length).toBeGreaterThanOrEqual(ledgerBefore);          // the earlier spending is still there
    for (const name of kept.filter(item => item.startsWith('live-original'))) expect(digest(path.join(cellDir, name))).toBe(hashes[name]);   // finished cells untouched
    expect(second.state.calls).toBe(1);                                                          // only the one cell that had no file yet (brief, fast); the finished and the failed cells are not repeated
  });
  it('refuses to resume a run whose inputs changed, so results of different inputs are never mixed', async () => {
    const out = tmp();
    await runBench(base(out));
    const changed = buildMatrix().map(spec => spec.cell === 'live-original' ? { ...spec, body: { ...(spec.body as object), prompt: 'a different prompt' } } : spec);
    await expect(runBench(base(out, { resume: true, matrix: changed }))).rejects.toThrow(/changed since this run started/);
  });
  it('a new run id in a new directory is unaffected by an earlier run', async () => {
    const a = tmp(); const b = tmp();
    await runBench(base(a)); await runBench(base(b, { runId: 'another-run' }));
    expect(read(path.join(b, 'ledger.json')).runId).toBe('another-run');
  });
});

describe('per-request budget gate through the production handler', () => {
  it('sends nothing when the request could not fit: the provider is never called', async () => {
    const out = tmp(); const stub = counting(recordedProvider());
    const result = await runBench(base(out, { maxTokens: 20_000, provider: stub.provider }));
    expect(stub.state.calls).toBe(0);
    expect(result.cells.map(c => c.requestOk)).toEqual([false, false]);
    expect(read(path.join(out, 'cells', 'live-original.intake.fast.json'))).toMatchObject({ status: 'refused', httpStatus: 429 });
    expect(read(path.join(out, 'summary.json')).budget.usedTokens).toBe(0);
    expect(read(path.join(out, 'summary.json')).comparison[0]).toMatchObject({ verdict: 'cannot-judge', meetsTarget: false });
  });
  it('lets the first attempt through but stops the correction when its worst case no longer fits (one provider call per cell, never a second)', async () => {
    const probe = tmp();
    await runBench(base(probe, { runId: 'probe' }));
    const reserve = read(path.join(probe, 'ledger.json')).calls[1].reserveTokens as number;       // worst case of a reasoning-mode attempt (the larger one, and the mode a correction uses)
    const out = tmp(); const stub = counting(alwaysInvalid);
    const cap = reserve + 1_510;                                                                   // room for one attempt (receipt 1,500) but not a second request of the same size plus the correction text
    await runBench(base(out, { maxTokens: cap, provider: stub.provider }));
    expect(stub.state.calls).toBe(2);                                                              // the first attempt of each cell; no correction was sent
    const ledger = read(path.join(out, 'ledger.json'));
    expect(ledger.calls.filter((c: { state: string }) => c.state === 'receipted')).toHaveLength(2);
    expect(read(path.join(out, 'summary.json')).budget.usedTokens).toBeLessThanOrEqual(cap);
    expect(read(path.join(out, 'cells', 'live-original.intake.fast.json'))).toMatchObject({ status: 'refused' });
  });
  it('with room for both attempts the same failing provider gets exactly the one shared correction and no third call', async () => {
    const out = tmp(); const stub = counting(alwaysInvalid);
    await runBench(base(out, { provider: stub.provider }));
    expect(stub.state.calls).toBe(4);                                                              // two cells x (first attempt + one correction)
    const cell = read(path.join(out, 'cells', 'live-original.intake.fast.json'));
    expect(cell.attempts.map((a: { mode: string }) => a.mode)).toEqual(['fast', 'reasoning']);
    expect(cell.status).toBe('failed');
  });
  it('a call limit stops further requests as well', async () => {
    const out = tmp(); const stub = counting(recordedProvider());
    await runBench(base(out, { maxCalls: 1, provider: stub.provider }));
    expect(stub.state.calls).toBe(1);
  });
});
