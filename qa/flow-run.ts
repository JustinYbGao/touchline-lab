// One full coaching flow through the PRODUCTION request path (createModelHandler: origin check, task policy, provider-call gate, receipt accounting, parsing,
// validation, the one shared correction), with a HARD attempt and token budget. Four business steps, each using what the step before it really returned:
//   1 intake   natural language + starting board           -> the model's scene, constraints and practice resources
//   2 revise   the first verified counterexample (fixed rule) -> a revised option, appended as a new version, retested on the original failing input
//   3 brief    the current version and its own current analysis
//   4 training the brief written in step 3, that scene, those resources
// Everything runs in reasoning mode, set here and not read from the environment. This is "real model + application request handling and business logic".
// It is NOT a browser run; the pages are checked separately with scripted responses.
//
// Evidence is written as it happens, to its own directory, which must not exist yet (there is no resume and no second allowance):
//   manifest.json   created once: run id, limits, the fixed input, digests of the sources
//   ledger.json     the hard token budget (qa/bench-budget.ts), written before each send and after each settlement
//   steps/NN-<name>.json   one file per step: the business JSON as returned, timings, request digests, provider attempts, ledger entries, checks
//   case.json       the case as the product would export it (importable)
//   summary.json    rewritten at the end, also after an interruption
// No key, no prompt text and no provider reasoning text is saved.
import fs from 'node:fs';
import path from 'node:path';
import { MAX_OUTPUT_TOKENS, MODEL } from '../server/deepseek';
import type { AttemptLog } from '../server/attempts';
import { UsageLimits } from '../server/limits';
import { policyFromEnv } from '../server/policy';
import { createModelHandler, loadConfig } from '../server/production';
import type { CounterEvidence } from '../src/ai/contracts';
import { activeRevision, appendCandidate, createCase, recordAnalysis, setArtifacts } from '../src/coach/case';
import { ENGINE_VERSION, type CoachCase, type CoachConstraint, type TrainingResources } from '../src/coach/contracts';
import { buildCoachAnalysis } from '../src/coach/evidence';
import { validateIntakeBoard, type IntakeBoardInput } from '../src/coach/intake-board';
import { exportCase, importCase } from '../src/coach/storage';
import { parseIntake } from '../src/coach/validation';
import { ExperimentBudget } from './bench-budget';
import { judgeQuality } from './bench-lib';
import { judgeBrief, judgeIntake, judgeTraining, QUALITY_RULES_VERSION, type Judged, type Scenario } from './bench-matrix';
import { post, sha256, writeAtomic, writeNew } from './bench-run';

const ORIGIN = 'https://bench.invalid';                                      // the host and origin qa/bench-run.ts's post() sends
const SOURCES = ['server/prompts.ts', 'server/coach.ts', 'server/brief-input.ts', 'server/deepseek.ts', 'server/plugin.ts', 'server/policy.ts', 'server/production.ts',
  'src/coach/schema.ts', 'src/ai/schema.ts', 'src/coach/validation.ts', 'src/ai/validation.ts', 'src/ai/diagnostics.ts', 'src/coach/intake-board.ts',
  'src/coach/brief-facts.ts', 'src/coach/retest.ts', 'src/coach/case.ts', 'qa/flow-run.ts', 'qa/bench-matrix.ts', 'qa/bench-budget.ts'];

export interface FlowInput { id: string; purpose: 'match-preparation' | 'half-time-adjustment'; prompt: string; board: IntakeBoardInput; resources: { outfieldPlayers: number; goalkeepers: number; minutes: number };
  /** Facts the program can check on the returned scene. */
  carrier: { number: number; near: { x: number; y: number }; within: number }; mustExist: number[] }

/** The input fixed before the first paid call. It is the right-winger problem of the acceptance examples, with the carrier stated on the board. */
export const JUDGE_FLOW_INPUT: FlowInput = {
  id: 'judge-flow-right-winger', purpose: 'match-preparation',
  prompt: 'Our right winger #7 has the ball at the position shown on the board, with #9 central and #2 supporting outside. He often cuts inside and shoots before looking up. '
    + 'Compare plausible options, including a ground cross or cutback when available, against an inside press and cover on #9. Do not ban cutting inside or shooting when the lane is open. '
    + 'Preserve the placed players. We have six outfield players, no goalkeeper, and twelve minutes for the practice.',
  board: { focusId: 7, players: [
    { id: 7, number: 7, team: 'home', role: 'W', x: 78, y: 56 }, { id: 9, number: 9, team: 'home', role: 'ST', x: 90, y: 30 }, { id: 2, number: 2, team: 'home', role: 'FB', x: 65, y: 55 },
    { id: 103, number: 3, team: 'away', role: 'FB', x: 83, y: 50 }, { id: 105, number: 5, team: 'away', role: 'CB', x: 92, y: 38 }, { id: 106, number: 6, team: 'away', role: 'CM', x: 75, y: 39 } ] },
  resources: { outfieldPlayers: 6, goalkeepers: 0, minutes: 12 },
  carrier: { number: 7, near: { x: 78, y: 56 }, within: 1 }, mustExist: [2, 7, 9],
};

export interface FlowOptions {
  mode: 'dry' | 'live'; runId: string; outDir: string;
  /** Provider ATTEMPTS actually sent, corrections and provider-rejected requests included. */
  maxAttempts: number; maxTokens: number; apiKey: string;
  provider?: typeof fetch; input?: FlowInput;
}
export type StepStatus = 'delivered' | 'clarification' | 'refused' | 'failed' | 'client-rejected' | 'error' | 'not-run' | 'not-covered';
export interface StepRecord { step: string; status: StepStatus; file?: string; reason?: string; detail?: Record<string, unknown> }

/** The counterexample the revise step uses: the first plan, in the order the scene lists its options, whose verified counterexample has a replayable input. */
export const firstReplayableCounter = (counters: CounterEvidence[]) => counters.find(counter => counter.found && counter.condition && counter.failure);

const scenarioOf = (input: FlowInput): Scenario => ({ id: input.id, expected: 'session', prompt: input.prompt, board: input.board, resources: input.resources, carrier: input.carrier, mustExist: input.mustExist });
const resourcesOf = (c: CoachCase): TrainingResources => c.resources;
const context = (c: CoachCase) => { const r = activeRevision(c); return { revisionId: r.id, needsProgramRefresh: r.needsProgramRefresh, session: r.session, constraints: r.constraints }; };

export async function runFlow(options: FlowOptions) {
  const { outDir, runId } = options;
  const input = options.input ?? JUDGE_FLOW_INPUT;
  if (!validateIntakeBoard(input.board)) throw new Error('The flow input has no valid starting board.');
  if (fs.existsSync(outDir)) throw new Error(`${outDir} exists: run "${runId}" already has evidence or a ledger. A flow run has no resume and no second allowance; use a new run id only with a new approval.`);
  const modes = policyFromEnv({});                                          // explicit: no MODEL_MODE_* from the environment can reach this run
  if (Object.values(modes).some(mode => mode !== 'reasoning')) throw new Error('The flow runs every task in reasoning mode.');
  const digests = { input: sha256(JSON.stringify(input)), sources: Object.fromEntries(SOURCES.map(file => [file, sha256(fs.readFileSync(file))])),
    config: sha256(JSON.stringify({ model: MODEL, maxOutputTokens: MAX_OUTPUT_TOKENS, qualityRules: QUALITY_RULES_VERSION, modes })) };
  writeNew(path.join(outDir, 'manifest.json'), JSON.stringify({ runId, kind: options.mode === 'live' ? 'live paid flow through the production request path (not a browser run)' : 'DRY RUN: stubbed provider; proves the harness only',
    qualityRules: QUALITY_RULES_VERSION, startedAt: new Date().toISOString(), limits: { maxAttempts: options.maxAttempts, maxTokens: options.maxTokens }, modes, engineVersion: ENGINE_VERSION,
    input, counterexampleRule: 'the first plan, in scene order, whose verified counterexample has a replayable input; none found = the revise step is not covered',
    steps: ['intake', 'revise', 'brief', 'training'], digests }, null, 1));
  const budget = new ExperimentBudget(path.join(outDir, 'ledger.json'), { runId, maxTokens: options.maxTokens, maxCalls: options.maxAttempts });

  // Two independent gates on what may be SENT. `sent` counts real fetches: an attempt the provider rejects still counts, and a released token reservation never
  // gives an attempt back. UsageLimits also counts every admitted call and never decrements it.
  let sent = 0;
  const limits = new UsageLimits({ perMinute: 100_000, dailyCalls: options.maxAttempts, dailyTokens: options.maxTokens });
  const base = loadConfig({ DEEPSEEK_API_KEY: options.apiKey, ALLOWED_ORIGINS: ORIGIN, ALLOW_UNAUTHENTICATED: '1' });
  const logs = new Map<string, AttemptLog[]>();
  const handler = createModelHandler({ ...base, modes }, limits, line => {
    const parsed = JSON.parse(line); if (parsed.event === 'model-attempt') logs.set(parsed.requestId, [...(logs.get(parsed.requestId) ?? []), parsed]);
  }, { beforeProviderCall: request => sent >= options.maxAttempts ? { status: 429, message: 'The flow attempt limit is reached. Nothing was sent.' } : budget.admit(request),
    onProviderReceipt: budget.record, onProviderNotCharged: budget.release });

  const sentRequests: { sha256: string; bytes: number; thinking: unknown }[] = [];
  const realFetch = globalThis.fetch;
  const provider = options.provider ?? realFetch;
  globalThis.fetch = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const text = String(init?.body ?? '');
    sent++;
    if (text) sentRequests.push({ sha256: sha256(text), bytes: Buffer.byteLength(text), thinking: JSON.parse(text).thinking });
    return provider(url, init);
  }) as typeof fetch;

  const steps: StepRecord[] = [];
  const stepsDir = path.join(outDir, 'steps');
  let current: CoachCase | undefined;
  let aborted: unknown;
  const startedAt = new Date().toISOString();
  const skip = (step: string, status: 'not-run' | 'not-covered', reason: string) => { steps.push({ step, status, reason }); };

  /** One model step: calls the production handler, then writes the step file at once. */
  async function model(n: number, step: string, route: string, body: unknown, judge?: (payload: Record<string, any>) => Judged) {
    budget.label = `${n}:${step}`;
    const before = new Set(logs.keys()); const sentBefore = sentRequests.length; const began = Date.now(); const stepStarted = new Date().toISOString();
    let httpStatus = 0; let payload: Record<string, any> | undefined; let failure: string | undefined;
    try { ({ status: httpStatus, payload } = await post(handler, route, body)); } catch (error) { failure = String((error as Error)?.message ?? error).slice(0, 300); aborted = error; }
    const totalMs = Date.now() - began;
    const attempts = [...logs.entries()].filter(([id]) => !before.has(id)).flatMap(([, list]) => list);
    let judged: Judged | undefined; let judgeError: string | undefined;
    if (!failure && httpStatus === 200 && judge) { try { judged = judge(payload!); } catch (error) { judgeError = String((error as Error)?.message ?? error).slice(0, 300); } }
    const status: StepStatus = failure ? 'error' : httpStatus === 429 ? 'refused' : httpStatus !== 200 ? 'failed' : judgeError ? 'client-rejected'
      : judged?.result === 'clarification' ? 'clarification' : 'delivered';
    const quality = judged ? judgeQuality(judged.checks, judged.required) : undefined;
    const file = path.join(stepsDir, `${String(n).padStart(2, '0')}-${step}.json`);
    writeNew(file, JSON.stringify({ runId, step, route, status, httpStatus, startedAt: stepStarted, finishedAt: new Date().toISOString(), totalMs,
      ...(failure ? { error: failure } : {}), ...(httpStatus && httpStatus !== 200 ? { error: String(payload?.error ?? '').slice(0, 500) } : {}), ...(judgeError ? { judgeError } : {}),
      requests: sentRequests.slice(sentBefore), attempts: attempts.map(({ requestId: _id, ...rest }) => rest), ledger: budget.ledger.calls.filter(call => call.label === budget.label),
      ...(judged ? { checks: judged.checks, checkSource: judged.provenance, requiredChecks: judged.required, quality, detail: judged.detail } : {}),
      result: httpStatus === 200 ? payload : undefined }, null, 1));
    return { status, httpStatus, payload, file, judged, quality, attempts, totalMs };
  }
  const record = (step: string, run: { status: StepStatus; file: string; quality?: string; totalMs: number; attempts: unknown[] }, detail: Record<string, unknown> = {}) =>
    steps.push({ step, status: run.status, file: run.file, detail: { quality: run.quality, totalMs: run.totalMs, providerAttempts: run.attempts.length, ...detail } });

  try {
    // 1 intake ---------------------------------------------------------------------------------------------------------------------------------------
    const intake = await model(1, 'intake', 'coach/intake', { prompt: input.prompt, purpose: input.purpose, conversation: [], board: input.board }, payload => {
      const judged = judgeIntake(scenarioOf(input), payload);
      if (judged.result !== 'session') return judged;
      const constraints: CoachConstraint[] = payload.constraints ?? [];
      const bannedMoves = constraints.filter(c => c.kind === 'avoid-action' && (c.action === 'shoot' || c.action === 'carry') && payload.session.scene.players.find((p: { id: number }) => p.id === c.playerId)?.number === input.carrier.number);
      judged.checks.noInventedBanOnShootingOrCarrying = bannedMoves.length ? 'fail' : 'pass'; judged.required.push('noInventedBanOnShootingOrCarrying');
      judged.provenance = { ...(judged.provenance ?? {}), noInventedBanOnShootingOrCarrying: 'program' };
      return judged;
    });
    if (intake.status === 'clarification') {
      record('intake', intake, { questions: intake.payload?.questions ?? [] });
      for (const step of ['revise', 'brief', 'training']) skip(step, 'not-run', 'intake asked for clarification; nothing was invented to continue');
    } else if (intake.status !== 'delivered') {
      record('intake', intake, { error: intake.payload?.error });
      for (const step of ['revise', 'brief', 'training']) skip(step, 'not-run', `intake did not deliver a scene (${intake.status})`);
    } else {
      let parsed: ReturnType<typeof parseIntake> | undefined; let parseError: string | undefined;
      try { const { meta: _meta, ...reply } = intake.payload as Record<string, any>; parsed = parseIntake(reply, input.board); } catch (error) { parseError = String((error as Error).message).slice(0, 300); }
      if (!parsed?.session) {
        steps.push({ step: 'intake', status: 'client-rejected', file: intake.file, reason: parseError ?? 'no session after parsing' });
        for (const step of ['revise', 'brief', 'training']) skip(step, 'not-run', 'the returned scene did not pass the application\'s own intake validation');
      } else {
        current = createCase(parsed.session, input.prompt, input.purpose, { constraints: parsed.constraints, meta: intake.payload!.meta, resources: parsed.resources ?? undefined });
        record('intake', intake, { resourcesFrom: parsed.resources ? 'the model reply' : 'application default (the reply carried none)', resources: current.resources });

        // 2 revise -------------------------------------------------------------------------------------------------------------------------------------
        const source = activeRevision(current);
        const firstAnalysis = buildCoachAnalysis(source.session, source.constraints, source.id);
        current = recordAnalysis(current, firstAnalysis);
        const counter = firstReplayableCounter(firstAnalysis.counters);
        const originalCounters = firstAnalysis.counters.map(c => ({ planId: c.planId, found: c.found }));
        if (!counter) {
          skip('revise', 'not-covered', 'no option has a verified counterexample with a replayable input; the revision path was not exercised. The flow continues on the original version.');
        } else {
          const revised = await model(2, 'revise', 'revise', { session: source.session, planId: counter.planId, condition: counter.condition, constraints: source.constraints });
          if (revised.status !== 'delivered') {
            record('revise', revised, { counterexamplePlan: counter.planId, error: revised.payload?.error });
          } else {
            try {
              current = appendCandidate(current, revised.payload!.revision, revised.payload!.meta, counter);
              const target = activeRevision(current);
              const retest = target.retest;
              const secondAnalysis = buildCoachAnalysis(target.session, target.constraints, target.id);
              current = recordAnalysis(current, secondAnalysis);
              record('revise', revised, { counterexamplePlan: counter.planId, revisedPlan: retest?.revisedPlanId, retestOutcome: retest?.outcome ?? 'no retest recorded',
                retest: retest ? { originalUtility: retest.originalUtility, revisedUtility: retest.revisedUtility, referenceUtility: retest.referenceUtility, threshold: retest.threshold, violations: retest.violations } : null,
                note: 'still-fails is a real result, not an interface failure; passes-original-check is not proof that the plan is fixed', optionsBefore: originalCounters.length, optionsAfter: target.session.plans.length });
            } catch (error) {
              steps.push({ step: 'revise', status: 'client-rejected', file: revised.file, reason: String((error as Error).message).slice(0, 300) });
            }
          }
        }

        // 3 brief --------------------------------------------------------------------------------------------------------------------------------------
        const revision = activeRevision(current);
        const analysis = buildCoachAnalysis(revision.session, revision.constraints, revision.id);
        const ctxFor = () => {
          const r = activeRevision(current!);
          return { frozen: current!, revision: r, analysis, evidenceIds: new Set(analysis.evidence.map(e => e.id)), evidencePlan: new Map(analysis.evidence.map(e => [e.id, e.planId])),
            allOptionsHaveCounterexample: analysis.counters.length > 0 && analysis.counters.every(c => c.found),
            counterexampleIds: new Set(analysis.evidence.filter(e => e.kind === 'counterexample').map(e => e.id)), resources: resourcesOf(current!) };
        };
        const brief = await model(3, 'brief', 'coach/brief', context(current), payload => judgeBrief(payload, ctxFor()));
        record('brief', brief, { revisionId: revision.id, options: revision.session.plans.length });
        if (brief.status !== 'delivered') {
          skip('training', 'not-run', `no brief was produced (${brief.status}); training needs this run's brief`);
        } else {
          current = setArtifacts(current, { brief: { value: brief.payload!.brief, meta: brief.payload!.meta, engineVersion: ENGINE_VERSION }, reviewed: false });

          // 4 training ---------------------------------------------------------------------------------------------------------------------------------
          const resources = resourcesOf(current);
          const training = await model(4, 'training', 'coach/training', { ...context(current), brief: brief.payload!.brief, resources }, payload => judgeTraining(payload, ctxFor()));
          record('training', training, { resources, note: 'a practice design to be tried with players; a simulated score is not a training effect' });
          if (training.status === 'delivered') {
            current = setArtifacts(current, { training: { value: training.payload!.training, meta: training.payload!.meta, engineVersion: ENGINE_VERSION, resources, reviewed: false } });
          }
        }
      }
    }
  } catch (error) {
    aborted = aborted ?? error;
  } finally {
    globalThis.fetch = realFetch;
    for (const step of ['intake', 'revise', 'brief', 'training']) if (!steps.some(item => item.step === step)) skip(step, 'not-run', aborted ? 'an earlier step stopped the run' : 'not reached');
    let caseFile: string | undefined; let roundTrip: string | undefined;
    if (current) {
      const text = exportCase(current);
      writeNew(path.join(outDir, 'case.json'), text); caseFile = path.join(outDir, 'case.json');
      try { const back = importCase(text); roundTrip = back.id === current.id && back.revisions.length === current.revisions.length ? 'ok' : 'differs'; } catch (error) { roundTrip = `import failed: ${(error as Error).message.slice(0, 200)}`; }
    }
    const ledger = budget.sessionTotals(); const snapshot = limits.snapshot();
    const reconciled = ledger.receiptedTokens === snapshot.receiptedTokens && ledger.estimatedTokens === snapshot.estimatedTokens && ledger.unreceiptedCalls === snapshot.unreceiptedCalls;
    writeAtomic(path.join(outDir, 'summary.json'), JSON.stringify({
      runId, evidenceKind: options.mode === 'live' ? 'live provider through the production request path (or a stub injected by a test); not a browser run' : 'DRY RUN, stubbed provider: nothing below is evidence of speed or quality',
      startedAt, finishedAt: new Date().toISOString(),
      status: aborted ? 'interrupted' : steps.every(item => item.status === 'delivered') ? 'all-steps-delivered' : 'incomplete',
      ...(aborted ? { interruptedBy: String((aborted as Error)?.message ?? aborted).slice(0, 300) } : {}),
      steps, caseFile, caseExportRoundTrip: roundTrip,
      attempts: { limit: options.maxAttempts, sent, ledgerEntriesNotReleased: budget.callsStarted, ledgerEntriesReleasedAsNotCharged: budget.ledger.calls.filter(call => call.state === 'not-charged').length,
        note: '`sent` counts every request that reached the provider, including ones it rejected. A released reservation does not return an attempt.' },
      budget: budget.summary(), reconciliation: { ledgerThisProcess: ledger, processCounters: snapshot, matches: reconciled },
      checkLabels: { program: 'checked by code on the saved results', modelText: 'checks of the model\'s text that code can do (ids, ownership); not a judgement of facts or football',
        review: 'AI or coach review of tactics, opponent behaviour, brief wording and practice usability: NOT done by this run; a coach review is not done' },
    }, null, 1));
  }
  if (aborted) throw aborted;
  return { steps, case: current, sent, budget, limits };
}
