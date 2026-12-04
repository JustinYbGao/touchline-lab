// A HARD token and call budget for one paid experiment. It is separate from the production soft threshold in server/limits.ts, which keeps its semantics.
//
// Before EVERY provider request (first attempts and corrections alike) the gate reserves the largest amount that request could cost:
//   reserve = the real serialized request size in bytes (a token is at least one byte, so this bounds input tokens from above) + the request's max_tokens.
// If spent + reserved + reserve would exceed the cap, the request is not sent. When the receipt arrives the reservation is replaced by the real tokens;
// a request that may have been billed without a receipt stays charged at its reserve. A refused or never-sent request is released.
//
// The ledger is a file written before each send and after each settlement. A fresh process refuses to start on an existing ledger unless it is resumed
// explicitly, a resumed run keeps what was already spent (it never receives a second copy of the quota), and a reservation left open by a crash is
// charged in full.
import fs from 'node:fs';
import path from 'node:path';
import type { ProviderRequestInfo } from '../server/deepseek';
import { estimateUnreceipted, type Receipt } from '../server/limits';

export type CallState = 'reserved' | 'receipted' | 'unreceipted' | 'not-charged' | 'interrupted';
export interface LedgerCall {
  index: number; label: string; state: CallState; reserveTokens: number;
  inputTokens?: number; outputTokens?: number; chargedTokens: number;
}
export interface Ledger { runId: string; maxTokens: number; maxCalls: number; startedAt: string; calls: LedgerCall[] }
export interface BudgetRefusal { status: 429; message: string }

const chargedOf = (call: LedgerCall) => call.state === 'not-charged' ? 0 : call.state === 'reserved' ? call.reserveTokens : call.chargedTokens;

export class ExperimentBudget {
  readonly ledger: Ledger;
  label = '';
  private firstIndexThisProcess: number;

  constructor(readonly file: string, limits: { runId: string; maxTokens: number; maxCalls: number }, options: { resume?: boolean } = {}) {
    if (!Number.isSafeInteger(limits.maxTokens) || limits.maxTokens < 1 || !Number.isSafeInteger(limits.maxCalls) || limits.maxCalls < 1) throw new Error('The experiment budget needs positive whole-number token and call limits.');
    if (fs.existsSync(file)) {
      if (!options.resume) throw new Error(`${file} already exists. Its budget is spent or in use; resume it explicitly (BENCH_RESUME=1) to continue with what is left. A new run needs a new BENCH_RUN_ID.`);
      const existing = JSON.parse(fs.readFileSync(file, 'utf8')) as Ledger;
      if (existing.runId !== limits.runId) throw new Error('The ledger belongs to a different run.');
      if (existing.maxTokens !== limits.maxTokens || existing.maxCalls !== limits.maxCalls) {
        throw new Error(`The ledger fixes this run's limits at ${existing.maxTokens} tokens and ${existing.maxCalls} calls. A resumed run cannot change them.`);
      }
      for (const call of existing.calls) if (call.state === 'reserved') { call.state = 'interrupted'; call.chargedTokens = call.reserveTokens; }
      this.ledger = existing;
    } else {
      this.ledger = { runId: limits.runId, maxTokens: limits.maxTokens, maxCalls: limits.maxCalls, startedAt: new Date().toISOString(), calls: [] };
    }
    this.firstIndexThisProcess = this.ledger.calls.length;
    this.save();
  }

  /** Tokens spent or reserved, never below what is really charged. */
  get used() { return this.ledger.calls.reduce((sum, call) => sum + chargedOf(call), 0); }
  get remaining() { return this.ledger.maxTokens - this.used; }
  get callsStarted() { return this.ledger.calls.filter(call => call.state !== 'not-charged').length; }

  /** The ProviderRequestInfo hook. Reserves, or refuses without sending. */
  admit = (request: ProviderRequestInfo): BudgetRefusal | undefined => {
    const reserve = request.requestBytes + request.maxOutputTokens;
    if (this.callsStarted + 1 > this.ledger.maxCalls) return { status: 429, message: 'The experiment call limit is reached. Nothing was sent.' };
    if (this.used + reserve > this.ledger.maxTokens) {
      return { status: 429, message: `The experiment token limit would be exceeded: this request could cost up to ${reserve} tokens and ${this.remaining} remain. Nothing was sent.` };
    }
    this.ledger.calls.push({ index: this.ledger.calls.length, label: this.label, state: 'reserved', reserveTokens: reserve, chargedTokens: reserve });
    this.save();
    return undefined;
  };

  private open() { return [...this.ledger.calls].reverse().find(call => call.state === 'reserved'); }

  /** The receipt hook: replace the reservation with the real amount, or keep the conservative estimate when there was no receipt. */
  record = (receipt: Receipt) => {
    const call = this.open();
    if (!call) throw new Error('A provider receipt arrived with no reserved request: the budget gate was bypassed.');
    if ('usage' in receipt) { call.state = 'receipted'; call.inputTokens = receipt.usage.inputTokens; call.outputTokens = receipt.usage.outputTokens; call.chargedTokens = receipt.usage.inputTokens + receipt.usage.outputTokens; }
    else { call.state = 'unreceipted'; call.chargedTokens = estimateUnreceipted(receipt.unreceipted); }
    this.save();
  };

  /** The request was refused by the provider with an error, cancelled before it was sent, or stopped by another gate: nothing was billed. */
  release = () => {
    const call = this.open();
    if (!call) return;
    call.state = 'not-charged'; call.chargedTokens = 0;
    this.save();
  };

  /** Totals for the calls this process made, to compare with the process's own usage counters. */
  sessionTotals() {
    const calls = this.ledger.calls.slice(this.firstIndexThisProcess).filter(call => call.state !== 'not-charged');
    return { calls: calls.length, receiptedTokens: calls.filter(c => c.state === 'receipted').reduce((s, c) => s + c.chargedTokens, 0),
      estimatedTokens: calls.filter(c => c.state === 'unreceipted').reduce((s, c) => s + c.chargedTokens, 0), unreceiptedCalls: calls.filter(c => c.state === 'unreceipted').length };
  }

  summary() {
    return { runId: this.ledger.runId, maxTokens: this.ledger.maxTokens, maxCalls: this.ledger.maxCalls, usedTokens: this.used, callsStarted: this.callsStarted,
      unreceiptedCalls: this.ledger.calls.filter(c => c.state === 'unreceipted').length, interruptedCalls: this.ledger.calls.filter(c => c.state === 'interrupted').length };
  }

  private save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.ledger, null, 1));
    fs.renameSync(temp, this.file);
  }
}
