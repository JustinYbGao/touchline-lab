// Runs the fixed comparison matrix through the PRODUCTION request path (createModelHandler: origin check, task policy, provider-call gate, receipt
// accounting, parsing, validation, the one shared correction). Used by qa/latency-bench.test.ts (opt-in) and tested with stubs in qa/bench-run.test.ts.
//
// Evidence is written as it happens, to its own directory:
//   <outDir>/manifest.json   created once (never overwritten): run id, limits, digests of inputs / prompt+schema+validator sources / config
//   <outDir>/ledger.json     hard token and call budget, written before each send and after each settlement (qa/bench-budget.ts)
//   <outDir>/cells/<cell>.<task>.<mode>.json   one file per finished cell, created exclusively (an existing file is never replaced)
//   <outDir>/summary.json    rewritten at the end, also when the run was interrupted
// A cell file holds the final business JSON (session, brief or training, with its usage metadata). It never holds model reasoning text, a key, or the
// provider envelope.
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { MAX_OUTPUT_TOKENS, MODEL } from '../server/deepseek';
import type { AttemptLog } from '../server/attempts';
import { UsageLimits } from '../server/limits';
import { policyFromEnv } from '../server/policy';
import { createModelHandler, loadConfig } from '../server/production';
import { ExperimentBudget } from './bench-budget';
import { deliveredKind, judgeQuality, pairOrder, summarize, type BenchMode, type Cell, type Expected } from './bench-lib';
import { frozenAnalysis, FROZEN_FILE, frozenCase, judgeBrief, judgeIntake, judgeTraining, MANUAL_REVIEW, QUALITY_RULES_VERSION, SCENARIOS, type Judged } from './bench-matrix';

const ORIGIN = 'https://bench.invalid';
const SOURCES = ['server/prompts.ts', 'server/coach.ts', 'server/deepseek.ts', 'server/plugin.ts', 'server/policy.ts', 'src/coach/schema.ts', 'src/ai/schema.ts',
  'src/coach/validation.ts', 'src/ai/validation.ts', 'src/ai/diagnostics.ts', 'src/coach/intake-board.ts', 'qa/bench-matrix.ts', 'qa/bench-lib.ts', 'src/coach/brief-facts.ts', 'server/brief-input.ts', 'src/coach/ui/SimulationFacts.tsx', 'src/coach/ui/Brief.tsx'];
export const sha256 = (value: string | Buffer) => crypto.createHash('sha256').update(value).digest('hex');

export interface Spec { cell: string; task: string; route: string; body: unknown; expected: Expected; pairIndex: number; judge: (payload: Record<string, any>) => Judged }

/** The full fixed matrix. Brief and training share one frozen analysis, so upstream differences cannot enter their comparison. */
export function buildMatrix(): Spec[] {
  const specs: Spec[] = SCENARIOS.map((scenario, index) => ({
    cell: scenario.id, task: 'intake', route: 'coach/intake', expected: scenario.expected, pairIndex: index,
    body: { prompt: scenario.prompt, purpose: 'match-preparation', conversation: [], ...(scenario.board ? { board: scenario.board } : {}) },
    judge: payload => judgeIntake(scenario, payload) }));
  const ctx = frozenAnalysis();
  const context = { revisionId: ctx.revision.id, needsProgramRefresh: false, session: ctx.revision.session, constraints: ctx.revision.constraints };
  specs.push({ cell: 'frozen-live-case', task: 'brief', route: 'coach/brief', body: context, expected: 'artifact', pairIndex: 3, judge: p => judgeBrief(p, ctx) });
  specs.push({ cell: 'frozen-live-case', task: 'training', route: 'coach/training', body: { ...context, brief: ctx.revision.brief!.value, resources: ctx.resources },
    expected: 'artifact', pairIndex: 4, judge: p => judgeTraining(p, ctx) });
  return specs;
}

/** A selection is a comma list of `cell` or `cell:task`. Empty means everything. */
export const isSelected = (spec: Spec, selection: string[] | undefined) => !selection?.length || selection.some(item => item === spec.cell || item === `${spec.cell}:${spec.task}`);

/** Provider stub used by the dry run: replays the recorded live case. It proves the harness only. */
export function recordedProvider(): typeof fetch {
  const frozen = frozenCase(); const record = frozen.revisions[0];
  const replies = { intake: { message: 'Draft ready.', questions: [], session: record.session, constraints: record.constraints, resources: frozen.resources ?? null },
    brief: record.brief!.value, training: record.training!.value };
  return async (_url, init) => {
    const body = JSON.parse(String(init?.body)); const user: string = body.messages[1].content;
    const reply = user.includes('TASK: Start a coach case') ? replies.intake : /Produce a decision brief|Write the coaching brief/.test(user) ? replies.brief : replies.training;
    return Response.json({ model: 'deepseek-flash', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(reply) } }],
      usage: { prompt_tokens: 1000, completion_tokens: 500, prompt_cache_hit_tokens: 0, completion_tokens_details: { reasoning_tokens: body.thinking.type === 'enabled' ? 400 : 0 } } });
  };
}
export const hasRecordedReply = (spec: Spec) => spec.cell === 'live-original' || spec.cell === 'frozen-live-case';

export interface BenchOptions {
  mode: 'dry' | 'live';
  runId: string; outDir: string; maxCalls: number; maxTokens: number; resume?: boolean;
  /** `cell` or `cell:task`, comma separated in BENCH_CELLS. */
  cells?: string[];
  apiKey: string;
  /** The provider. Defaults to the real `fetch`. Tests and the dry run pass a stub. */
  provider?: typeof fetch;
  matrix?: Spec[];
}

export const writeNew = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, { flag: 'wx' }); };
export const writeAtomic = (file: string, text: string) => { fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); };

export async function post(handler: ReturnType<typeof createModelHandler>, route: string, body: unknown) {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    method: 'POST', url: `/api/ai/${route}`, headers: { host: 'bench.invalid', origin: ORIGIN, 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' },
  }) as unknown as IncomingMessage;
  let status = 0; let payload: Record<string, any> = {};
  const res = Object.assign(new EventEmitter(), { writableEnded: false, destroyed: false, writeHead: (code: number) => { status = code; },
    end: (text: string) => { payload = JSON.parse(text); (res as unknown as { writableEnded: boolean }).writableEnded = true; } }) as unknown as ServerResponse;
  await handler(req, res, () => { throw new Error('Unexpected next()'); });
  return { status, payload };
}

export async function runBench(options: BenchOptions) {
  const { outDir, runId } = options;
  const matrix = options.matrix ?? buildMatrix();
  const selected = matrix.filter(spec => isSelected(spec, options.cells));
  const manifestFile = path.join(outDir, 'manifest.json');
  const digests = {
    inputs: sha256(JSON.stringify(matrix.map(s => ({ cell: s.cell, task: s.task, route: s.route, body: s.body, expected: s.expected })))),
    sources: Object.fromEntries(SOURCES.map(file => [file, sha256(fs.readFileSync(file))])),
    frozenInput: sha256(fs.readFileSync(FROZEN_FILE)),
    config: sha256(JSON.stringify({ model: MODEL, maxOutputTokens: MAX_OUTPUT_TOKENS, qualityRules: QUALITY_RULES_VERSION, modes: { fast: policyFromEnv({ MODEL_MODE_DEFAULT: 'fast' }), reasoning: policyFromEnv({}) } })),
  };
  const manifest = { runId, kind: options.mode === 'live' ? 'live paid comparison through the production request path' : 'DRY RUN: stubbed provider; proves the harness only, no speed or quality claim',
    qualityRules: QUALITY_RULES_VERSION, startedAt: new Date().toISOString(), limits: { maxCalls: options.maxCalls, maxTokens: options.maxTokens }, selection: options.cells ?? 'all',
    changedVariable: 'thinking mode only (same model, prompt, schema, output limit, validation, executor and shared sample pool)', digests, manualReview: MANUAL_REVIEW };
  if (fs.existsSync(manifestFile)) {
    if (!options.resume) throw new Error(`${manifestFile} exists: run "${runId}" already has evidence here. Use a new BENCH_RUN_ID, or BENCH_RESUME=1 to continue it without replacing anything.`);
    const old = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    if (JSON.stringify(old.digests) !== JSON.stringify(digests)) throw new Error('The inputs, prompts, schemas, validators or configuration changed since this run started. Resume refused; use a new run id.');
  } else writeNew(manifestFile, JSON.stringify(manifest, null, 1));
  const budget = new ExperimentBudget(path.join(outDir, 'ledger.json'), { runId, maxTokens: options.maxTokens, maxCalls: options.maxCalls }, { resume: options.resume });

  const limits = new UsageLimits({ perMinute: 100_000, dailyCalls: options.maxCalls, dailyTokens: options.maxTokens });
  const base = loadConfig({ DEEPSEEK_API_KEY: options.apiKey, ALLOWED_ORIGINS: ORIGIN, ALLOW_UNAUTHENTICATED: '1' });
  const logs = new Map<string, AttemptLog[]>();
  const handlerFor = (mode: BenchMode) => createModelHandler({ ...base, modes: policyFromEnv({ MODEL_MODE_DEFAULT: mode }) }, limits, line => {
    const parsed = JSON.parse(line); if (parsed.event === 'model-attempt') logs.set(parsed.requestId, [...(logs.get(parsed.requestId) ?? []), parsed]);
  }, { beforeProviderCall: budget.admit, onProviderReceipt: budget.record, onProviderNotCharged: budget.release });
  const handlers = { fast: handlerFor('fast'), reasoning: handlerFor('reasoning') };

  // Records what was sent (digest, size, thinking field), never the prompt text.
  const sentRequests: { sha256: string; bytes: number; thinking: unknown }[] = [];
  const realFetch = globalThis.fetch;
  const provider = options.provider ?? realFetch;
  globalThis.fetch = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const text = String(init?.body ?? '');
    if (text) sentRequests.push({ sha256: sha256(text), bytes: Buffer.byteLength(text), thinking: JSON.parse(text).thinking });
    return provider(url, init);
  }) as typeof fetch;

  const cellsDir = path.join(outDir, 'cells');
  const cells: Cell[] = []; const records: { file: string; cell: string; task: string; mode: string; status: string; quality: string }[] = [];
  const notRun: { cell: string; task: string; mode?: string; reason: string }[] = [];
  let aborted: unknown;
  const stamp = new Date().toISOString();
  try {
    const order: { spec: Spec; mode: BenchMode; position: number }[] = selected.flatMap(spec => pairOrder(spec.pairIndex).map((mode, position) => ({ spec, mode, position })));
    for (const spec of matrix) if (!selected.includes(spec)) notRun.push({ cell: spec.cell, task: spec.task, reason: 'not selected (BENCH_CELLS)' });
    for (const { spec, mode, position } of order) {
      const file = path.join(cellsDir, `${spec.cell}.${spec.task}.${mode}.json`);
      if (fs.existsSync(file)) {                                                // finished in an earlier process: keep it, load it, never repeat or replace it
        const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        cells.push(saved.summaryCell); records.push({ file, cell: spec.cell, task: spec.task, mode, status: saved.status, quality: saved.summaryCell.quality });
        continue;
      }
      if (aborted) { notRun.push({ cell: spec.cell, task: spec.task, mode, reason: 'an earlier cell stopped the run' }); continue; }
      if (options.mode === 'dry' && !options.matrix && !hasRecordedReply(spec)) { notRun.push({ cell: spec.cell, task: spec.task, mode, reason: 'no recorded reply for this input; needs a live run' }); continue; }
      budget.label = `${spec.cell}:${spec.task}:${mode}`;
      const before = new Set(logs.keys()); const sentBefore = sentRequests.length; const startedAt = new Date().toISOString(); const began = Date.now();
      let httpStatus = 0; let payload: Record<string, any> | undefined; let failure: string | undefined;
      try { ({ status: httpStatus, payload } = await post(handlers[mode], spec.route, spec.body)); }
      catch (error) { failure = String((error as Error)?.message ?? error).slice(0, 300); aborted = error; }
      const totalMs = Date.now() - began;
      const attempts = [...logs.entries()].filter(([id]) => !before.has(id)).flatMap(([, list]) => list);
      const ledgerCalls = budget.ledger.calls.filter(call => call.label === budget.label);

      let judged: Judged = { result: 'none', checks: {}, required: [], detail: {} }; let judgeError: string | undefined;
      if (!failure && httpStatus === 200) { try { judged = spec.judge(payload!); } catch (error) { judgeError = String((error as Error)?.message ?? error).slice(0, 300); } }
      const requestOk = !failure && httpStatus === 200;
      const delivered = deliveredKind(spec.expected, requestOk && !judgeError, judged.result);
      const quality = delivered ? judgeQuality(judged.checks, judged.required) : 'unchecked';
      const sum = (pick: (a: AttemptLog) => number | undefined) => attempts.reduce((s, a) => s + (pick(a) ?? 0), 0);
      const summaryCell: Cell = { cell: spec.cell, task: spec.task, mode, order: position, expected: spec.expected, requestOk, delivered, checks: judged.checks, requiredChecks: judged.required,
        quality, totalMs, providerMs: attempts.map(a => a.providerMs), corrected: attempts.length > 1,
        attempts: attempts.map(a => ({ mode: a.mode, finishReason: a.finishReason, correction: a.correction, outputTokens: a.outputTokens, reasoningTokens: a.reasoningTokens, inputTokens: a.inputTokens })),
        tokens: { input: sum(a => a.inputTokens), output: sum(a => a.outputTokens), reasoning: sum(a => a.reasoningTokens) },
        unreceiptedAttempts: ledgerCalls.filter(c => c.state === 'unreceipted' || c.state === 'interrupted').length,
        estimatedTokens: ledgerCalls.filter(c => c.state === 'unreceipted' || c.state === 'interrupted').reduce((s, c) => s + c.chargedTokens, 0) };
      const status = failure ? 'error' : httpStatus === 200 ? (judgeError ? 'judge-error' : delivered ? 'delivered' : 'wrong-kind') : httpStatus === 429 ? 'refused' : 'failed';
      cells.push(summaryCell);
      // Written immediately and exclusively: a later failure cannot remove it.
      writeNew(file, JSON.stringify({ runId, cell: spec.cell, task: spec.task, mode, order: position, expected: spec.expected, status, qualityRules: QUALITY_RULES_VERSION, startedAt, finishedAt: new Date().toISOString(), httpStatus,
        ...(failure ? { error: failure } : {}), ...(httpStatus && httpStatus !== 200 ? { error: String(payload?.error ?? '').slice(0, 500) } : {}), ...(judgeError ? { judgeError } : {}),
        requests: sentRequests.slice(sentBefore), attempts: attempts.map(({ requestId: _id, ...rest }) => rest), ledger: ledgerCalls,
        checks: judged.checks, checkSource: judged.provenance, requiredChecks: judged.required, quality, detail: judged.detail, summaryCell,
        result: httpStatus === 200 ? payload : undefined }, null, 1));
      records.push({ file, cell: spec.cell, task: spec.task, mode, status, quality });
    }
  } finally {
    globalThis.fetch = realFetch;
    const session = budget.sessionTotals(); const snapshot = limits.snapshot();
    const reconciled = session.receiptedTokens === snapshot.receiptedTokens && session.estimatedTokens === snapshot.estimatedTokens && session.unreceiptedCalls === snapshot.unreceiptedCalls;
    writeAtomic(path.join(outDir, 'summary.json'), JSON.stringify({
      runId, evidenceKind: options.mode === 'live' ? 'live provider (or a stub injected by a test)' : 'DRY RUN, stubbed provider: timings, tokens and verdicts below are NOT evidence of speed or quality',
      finishedAt: new Date().toISOString(), startedAt: stamp, status: aborted ? 'interrupted' : notRun.length ? 'incomplete' : 'complete',
      ...(aborted ? { interruptedBy: String((aborted as Error)?.message ?? aborted).slice(0, 300) } : {}),
      cellFiles: records, notRun, budget: budget.summary(), reconciliation: { ledgerThisProcess: session, processCounters: { receiptedTokens: snapshot.receiptedTokens, estimatedTokens: snapshot.estimatedTokens, unreceiptedCalls: snapshot.unreceiptedCalls }, matches: reconciled },
      comparison: summarize(cells), manualReview: { status: 'pending', items: MANUAL_REVIEW },
    }, null, 1));
  }
  if (aborted) throw aborted;
  return { cells, notRun, budget, limits };
}
