import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_OUTPUT_TOKENS } from '../server/deepseek';
import { ExperimentBudget } from './bench-budget';

const dirs: string[] = [];
const ledgerFile = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-budget-')); dirs.push(dir); return path.join(dir, 'ledger.json'); };
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true }); });
const request = (requestBytes: number) => ({ requestBytes, maxOutputTokens: MAX_OUTPUT_TOKENS });
const usage = (inputTokens: number, outputTokens: number) => ({ usage: { inputTokens, outputTokens, cachedInputTokens: 0, reasoningTokens: 0, requests: 1 } });

describe('hard experiment budget', () => {
  it('refuses a request whose WORST case does not fit, although the old historical planning figure said it would', () => {
    const budget = new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 350_000, maxCalls: 24 });
    expect(budget.admit(request(325_000 - MAX_OUTPUT_TOKENS))).toBeUndefined();
    budget.record(usage(325_000 - MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS));
    expect(budget.used).toBe(325_000);
    const oldPlanningRule = (used: number) => used + 25_000 <= 350_000;                   // training = 25,000 from a past receipt
    expect(oldPlanningRule(budget.used)).toBe(true);
    // the real request: 12,985 input bytes + the 16,384 output it may produce = 29,369, so 354,369 in the worst case
    expect(budget.admit(request(12_985))).toMatchObject({ status: 429 });
    expect(budget.callsStarted).toBe(1);                                                   // nothing was reserved or sent
  });
  it('never lets recorded use plus the next request pass the cap (property over many sizes)', () => {
    const budget = new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 100_000, maxCalls: 50 });
    let sent = 0;
    for (const bytes of [30_000, 12_000, 9_000, 40_000, 5_000, 21_000, 3_000]) {
      const before = budget.used;
      const refusal = budget.admit(request(bytes));
      if (refusal) { expect(before + bytes + MAX_OUTPUT_TOKENS).toBeGreaterThan(100_000); continue; }
      sent++; expect(budget.used).toBeLessThanOrEqual(100_000);
      budget.record(usage(Math.floor(bytes / 3), 4_000));
    }
    expect(sent).toBeGreaterThan(0);
    expect(budget.used).toBeLessThanOrEqual(100_000);
  });
  it('the exact boundary: spent + reserve equal to the cap is allowed, one more is not', () => {
    const budget = new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 50_000, maxCalls: 5 });
    expect(budget.admit(request(50_000 - MAX_OUTPUT_TOKENS + 1))).toBeDefined();
    expect(budget.admit(request(50_000 - MAX_OUTPUT_TOKENS))).toBeUndefined();
  });
  it('counts a correction as a request of its own and refuses it when it does not fit', () => {
    const budget = new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 70_000, maxCalls: 5 });
    expect(budget.admit(request(30_000))).toBeUndefined();
    budget.record(usage(10_000, 16_384));                                // the first attempt used 26,384
    expect(budget.admit(request(30_000))).toBeDefined();                 // 26,384 + 46,384 > 70,000: the correction is not sent
    expect(budget.callsStarted).toBe(1);
  });
  it('enforces the call limit', () => {
    const budget = new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 1_000_000, maxCalls: 1 });
    expect(budget.admit(request(10))).toBeUndefined(); budget.record(usage(5, 5));
    expect(budget.admit(request(10))).toMatchObject({ status: 429 });
  });
  it('charges a request with no receipt at its conservative reserve, and releases one that was never billed', () => {
    const budget = new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 500_000, maxCalls: 9 });
    budget.admit(request(20_000)); budget.record({ unreceipted: { requestBytes: 20_000 } });
    expect(budget.used).toBe(20_000 + MAX_OUTPUT_TOKENS);
    expect(budget.summary().unreceiptedCalls).toBe(1);
    budget.admit(request(20_000)); budget.release();
    expect(budget.used).toBe(20_000 + MAX_OUTPUT_TOKENS);
    expect(budget.callsStarted).toBe(1);
  });
  it('a receipt with no reserved request means the gate was bypassed and is an error, not a silent zero', () => {
    expect(() => new ExperimentBudget(ledgerFile(), { runId: 'r', maxTokens: 10, maxCalls: 1 }).record(usage(1, 1))).toThrow(/bypassed/);
  });
});

describe('the ledger survives restarts and cannot be duplicated', () => {
  it('refuses to start on an existing ledger without an explicit resume, so a re-run cannot get a fresh quota', () => {
    const file = ledgerFile();
    new ExperimentBudget(file, { runId: 'r', maxTokens: 100_000, maxCalls: 4 }).admit(request(1_000));
    expect(() => new ExperimentBudget(file, { runId: 'r', maxTokens: 100_000, maxCalls: 4 })).toThrow(/already exists/);
  });
  it('a resumed run keeps what was spent, and a request left open by a crash is charged in full', () => {
    const file = ledgerFile();
    const first = new ExperimentBudget(file, { runId: 'r', maxTokens: 100_000, maxCalls: 4 });
    first.admit(request(10_000)); first.record(usage(8_000, 2_000));
    first.admit(request(20_000));                                        // process dies here: sent, no receipt, no settlement
    const second = new ExperimentBudget(file, { runId: 'r', maxTokens: 100_000, maxCalls: 4 }, { resume: true });
    expect(second.used).toBe(10_000 + 20_000 + MAX_OUTPUT_TOKENS);
    expect(second.summary().interruptedCalls).toBe(1);
    expect(second.callsStarted).toBe(2);
  });
  it('a resumed run cannot raise its limits or belong to another run', () => {
    const file = ledgerFile();
    new ExperimentBudget(file, { runId: 'r', maxTokens: 100_000, maxCalls: 4 });
    expect(() => new ExperimentBudget(file, { runId: 'r', maxTokens: 900_000, maxCalls: 4 }, { resume: true })).toThrow(/cannot change/);
    expect(() => new ExperimentBudget(file, { runId: 'other', maxTokens: 100_000, maxCalls: 4 }, { resume: true })).toThrow(/different run/);
  });
  it('is on disk before the request is sent', () => {
    const file = ledgerFile();
    const budget = new ExperimentBudget(file, { runId: 'r', maxTokens: 100_000, maxCalls: 4 });
    budget.label = 'cell:intake:fast'; budget.admit(request(1_000));
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).calls).toEqual([expect.objectContaining({ label: 'cell:intake:fast', state: 'reserved', reserveTokens: 1_000 + MAX_OUTPUT_TOKENS })]);
  });
});
