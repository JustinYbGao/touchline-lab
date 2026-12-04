// The single-flow runner with a STUBBED provider: the chain of steps, the hard attempt and token gates, accounting, persistence and refusal to run twice.
// No network, no tokens. Nothing here says anything about real model speed or quality.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_OUTPUT_TOKENS } from '../server/deepseek';
import { importCase } from '../src/coach/storage';
import { validateIntakeBoard } from '../src/coach/intake-board';
import { firstReplayableCounter, JUDGE_FLOW_INPUT, runFlow } from './flow-run';
import { flowStub, MARK, REVISED_ID, stubInput, type StubOptions } from './flow-stub';

const dirs: string[] = [];
const fresh = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-flow-')); dirs.push(dir); return path.join(dir, 'run'); };
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const KEY = 'sk-test-not-a-real-key';

async function flow(stubOptions: StubOptions = {}, limits: { maxAttempts?: number; maxTokens?: number } = {}) {
  const out = fresh(); const stub = flowStub(stubOptions);
  let thrown: unknown;
  try { await runFlow({ mode: 'dry', runId: 'flow-test', outDir: out, maxAttempts: limits.maxAttempts ?? 5, maxTokens: limits.maxTokens ?? 150_000, apiKey: KEY, provider: stub.provider, input: stubInput() }); }
  catch (error) { thrown = error; }
  return { out, stub, thrown, summary: read(path.join(out, 'summary.json')) };
}
const step = (summary: any, name: string) => summary.steps.find((item: any) => item.step === name);

describe('the input fixed before the paid run', () => {
  it('is the right-winger problem with exactly the six board players of the acceptance examples and the stated resources', () => {
    const examples = read('docs/kiro-handoff/examples/acceptance-scenarios.json').find((item: any) => item.id === 'possession-conflict');
    expect(JUDGE_FLOW_INPUT.board.players).toEqual(examples.board.players);
    expect(JUDGE_FLOW_INPUT.board.focusId).toBe(7);                          // the carrier is stated on the board, not inherited from the conflicting text
    expect(validateIntakeBoard(JUDGE_FLOW_INPUT.board)).toBeTruthy();
    expect(JUDGE_FLOW_INPUT.resources).toEqual({ outfieldPlayers: 6, goalkeepers: 0, minutes: 12 });
    expect(JUDGE_FLOW_INPUT.prompt).toContain('Do not ban cutting inside or shooting when the lane is open.');
    expect(JUDGE_FLOW_INPUT.prompt).toContain('six outfield players, no goalkeeper, and twelve minutes');
  });
});

describe('the four steps use what the step before them returned', () => {
  it('revise, brief and training requests carry the returned scene, the revised option and the returned brief, not the saved case', async () => {
    const { stub, summary, out } = await flow();
    expect(stub.tasks()).toEqual(['intake', 'revise', 'brief', 'training']);
    const text = (task: string) => stub.seen.find(item => item.task === task)!.text;
    for (const task of ['revise', 'brief', 'training']) expect(text(task)).toContain(MARK.intake);        // the scene the intake step returned
    expect(text('brief')).toContain(REVISED_ID);                                                           // brief is for the CURRENT version, which holds the revised option
    expect(text('brief')).toContain(MARK.revision);
    expect(text('training')).toContain(MARK.brief);                                                        // training is built from this run's brief
    expect(text('training')).toContain(REVISED_ID);
    expect(summary.status).toBe('all-steps-delivered');
    const brief = read(path.join(out, 'steps/03-brief.json')); const training = read(path.join(out, 'steps/04-training.json'));
    expect(brief.result.brief.headline).toContain(MARK.brief);
    expect(brief.result.brief.recommendations[0].planId).toBe(REVISED_ID);
    expect(training.result.training.title).toContain(`${MARK.training} after ${MARK.brief}`);
  });
  it('the revision is appended as a new version and retested on the original failing input; a still-fails result is reported as it is', async () => {
    const { summary, out } = await flow();
    expect(step(summary, 'revise')).toMatchObject({ status: 'delivered', detail: { counterexamplePlan: 'p1-turn-left', revisedPlan: REVISED_ID, retestOutcome: 'still-fails', optionsBefore: 3, optionsAfter: 4 } });
    const saved = importCase(fs.readFileSync(path.join(out, 'case.json'), 'utf8'));
    expect(saved.revisions).toHaveLength(2);
    const latest = saved.revisions.find(item => item.id === saved.activeRevisionId)!;
    expect(latest.retest).toMatchObject({ originalPlanId: 'p1-turn-left', revisedPlanId: REVISED_ID, outcome: 'still-fails' });
    expect(latest.brief?.value.headline).toContain(MARK.brief);
    expect(latest.training?.value.title).toContain(MARK.training);
    expect(summary.caseExportRoundTrip).toBe('ok');
  });
  it('saves every step as it finishes, with the raw business JSON, request digests and ledger entries, and never a key or reasoning text', async () => {
    const { out } = await flow();
    expect(fs.readdirSync(path.join(out, 'steps')).sort()).toEqual(['01-intake.json', '02-revise.json', '03-brief.json', '04-training.json']);
    const brief = read(path.join(out, 'steps/03-brief.json'));
    expect(brief).toMatchObject({ status: 'delivered', httpStatus: 200, requests: [{ thinking: { type: 'enabled' }, bytes: expect.any(Number), sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }], ledger: [{ state: 'receipted', label: '3:brief' }] });
    expect(brief.checkSource['program.numbers-match-executor']).toBe('program');        // program facts and model-text checks stay labelled apart
    expect(brief.checkSource.evidenceIdsAreReal).toBe('model-text');
    for (const name of fs.readdirSync(out, { recursive: true, encoding: 'utf8' })) {
      const file = path.join(out, name);
      if (fs.statSync(file).isFile()) { const text = fs.readFileSync(file, 'utf8'); expect(text).not.toContain(KEY); expect(text).not.toContain('reasoning_content'); }
    }
  });
  it('runs in reasoning mode whatever the environment says', async () => {
    process.env.MODEL_MODE_DEFAULT = 'fast';
    try {
      const { out } = await flow();
      expect(read(path.join(out, 'manifest.json')).modes).toMatchObject({ intake: 'reasoning', brief: 'reasoning', training: 'reasoning' });
      for (const file of fs.readdirSync(path.join(out, 'steps'))) expect(read(path.join(out, 'steps', file)).requests.every((r: any) => r.thinking.type === 'enabled')).toBe(true);
    } finally { delete process.env.MODEL_MODE_DEFAULT; }
  });
});

describe('what each outcome is reported as', () => {
  it('a clarification is a clarification: nothing is invented and the later steps are not run', async () => {
    const { stub, summary } = await flow({ clarify: true });
    expect(step(summary, 'intake').status).toBe('clarification');
    expect(['revise', 'brief', 'training'].map(name => step(summary, name).status)).toEqual(['not-run', 'not-run', 'not-run']);
    expect(stub.seen).toHaveLength(1);
    expect(summary.status).toBe('incomplete');
  });
  it('no verified counterexample: the revision path is "not covered", the flow continues on the original version and is not called fully accepted', async () => {
    const hold = (id: string, actor: number, x: number, y: number) => ({ id, title: id, summary: 'hold', steps: [{ id: `${id}-h`, actorId: actor, kind: 'hold', target: { x, y }, targetId: null, start: 0, end: 8, after: null, condition: 'always', radius: 0.5 }] });
    const { stub, summary } = await flow({ mutateScene: scene => { scene.plans = [hold('h1', 6, 52, 34), hold('h2', 8, 62, 30)]; scene.opponents = [hold('o1', 110, 88, 34), hold('o2', 109, 70, 50)]; } });
    expect(step(summary, 'revise')).toMatchObject({ status: 'not-covered', reason: expect.stringContaining('not exercised') });
    expect(stub.tasks()).not.toContain('revise');
    expect(stub.seen.find(item => item.task === 'brief')!.text).toContain('h1');                // the brief is for the original version
    expect(summary.status).not.toBe('all-steps-delivered');
  });
  it('the counterexample rule is: the first option, in scene order, whose counterexample was found and can be replayed', () => {
    const counter = (planId: string, found: boolean, replayable: boolean) => ({ planId, found, condition: replayable ? { opponentId: 'o', reaction: 0, pace: 1, passError: 0, seed: 1 } : null, failure: replayable ? {} : null }) as any;
    expect(firstReplayableCounter([counter('a', false, false), counter('b', true, false), counter('c', true, true), counter('d', true, true)])?.planId).toBe('c');
    expect(firstReplayableCounter([counter('a', false, false)])).toBeUndefined();
  });
  it('a provider failure in one step keeps the earlier results and marks the later steps as not run', async () => {
    const { summary, out } = await flow({ failTask: 'brief' });
    expect(['intake', 'revise'].map(name => step(summary, name).status)).toEqual(['delivered', 'delivered']);
    expect(step(summary, 'brief').status).not.toBe('delivered');
    expect(step(summary, 'training')).toMatchObject({ status: 'not-run' });
    expect(fs.existsSync(path.join(out, 'steps/01-intake.json'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'steps/02-revise.json'))).toBe(true);
    expect(importCase(fs.readFileSync(path.join(out, 'case.json'), 'utf8')).revisions).toHaveLength(2);
  });
});

describe('the hard gates on what may be sent', () => {
  it('a correction goes through the same ledger, is larger than the first request, and is the last allowed attempt for that step', async () => {
    const { stub, summary, out } = await flow({ invalid: ['brief'] });
    expect(stub.tasks()).toEqual(['intake', 'revise', 'brief', 'brief']);                  // one correction, no third attempt
    const brief = read(path.join(out, 'steps/03-brief.json'));
    expect(brief.ledger.map((call: any) => call.label)).toEqual(['3:brief', '3:brief']);
    expect(brief.ledger[1].reserveTokens).toBeGreaterThan(brief.ledger[0].reserveTokens); // the correction carries the error text, so its real size is reserved
    const [first, second] = stub.seen.filter(item => item.task === 'brief');
    expect(brief.ledger[0].reserveTokens).toBe(first.bytes + MAX_OUTPUT_TOKENS);
    expect(brief.ledger[1].reserveTokens).toBe(second.bytes + MAX_OUTPUT_TOKENS);
    expect(brief.attempts).toHaveLength(2);
    expect(step(summary, 'brief').status).toBe('failed');
    expect(step(summary, 'training').status).toBe('not-run');
    expect(summary.attempts.sent).toBe(4);
  });
  it('the token limit refuses a request whose real reservation would not fit, and the provider is not called for it', async () => {
    const probe = await flow();
    const reviseBytes = probe.stub.seen.find(item => item.task === 'revise')!.bytes;
    const exactly = 1500 + reviseBytes + MAX_OUTPUT_TOKENS;                                  // the intake receipt (1,500) plus the revise request's full reservation
    const fits = await flow({}, { maxTokens: exactly });
    expect(fits.stub.tasks()).toContain('revise');
    const short = await flow({}, { maxTokens: exactly - 1 });                                // one token short of what the revise request could cost
    expect(step(short.summary, 'revise').status).toBe('refused');
    expect(short.stub.tasks()).not.toContain('revise');                                      // the provider was never called for it
    expect(short.summary.attempts.sent).toBe(short.stub.seen.length);
    expect(short.summary.budget.usedTokens).toBeLessThanOrEqual(exactly - 1);
    expect(step(short.summary, 'brief').status).toBe('delivered');                           // the flow goes on with the original version, and says so
  });
  it('the attempt limit counts requests the provider rejected: a released token reservation does not give an attempt back', async () => {
    // revise is rejected (sent, HTTP 400, no usage, nothing charged). Brief is attempt 3. A fourth attempt must not be sent.
    const { stub, summary } = await flow({ rejectTask: 'revise' }, { maxAttempts: 3 });
    expect(stub.tasks()).toEqual(['intake', 'revise', 'brief']);
    expect(step(summary, 'revise').status).toBe('failed');
    expect(step(summary, 'brief').status).toBe('delivered');                                // the flow goes on with the original version
    expect(step(summary, 'training').status).toBe('refused');
    expect(summary.attempts).toMatchObject({ limit: 3, sent: 3, ledgerEntriesReleasedAsNotCharged: 1, ledgerEntriesNotReleased: 2 });  // the ledger alone would have shown 2 and allowed a 4th
  });
  it('no more than the limit is ever sent, whatever fails', async () => {
    const { stub } = await flow({ rejectFrom: 1 }, { maxAttempts: 2 });
    expect(stub.seen.length).toBeLessThanOrEqual(2);
  });
  it('a reply without a receipt is charged at the conservative estimate and flagged; that charge can use up the hard limit, and the ledger agrees with the process counters', async () => {
    const { summary, out, stub } = await flow({ noUsage: true });
    const calls = read(path.join(out, 'ledger.json')).calls;
    expect(calls.map((call: any) => call.state)).toEqual(['unreceipted', 'unreceipted', 'unreceipted']);
    expect(calls.every((call: any) => call.chargedTokens > 30_000)).toBe(true);              // the estimate is the request's reservation, not zero
    expect(step(summary, 'training').status).toBe('refused');                                // three unreceipted calls left no room for a fourth under 150,000
    expect(stub.tasks()).toEqual(['intake', 'revise', 'brief']);
    expect(summary.budget).toMatchObject({ unreceiptedCalls: 3 });
    expect(summary.budget.usedTokens).toBeLessThanOrEqual(150_000);
    expect(summary.reconciliation.matches).toBe(true);
  });
  it('receipts reconcile with the process counters and with what was sent', async () => {
    const { summary, stub } = await flow();
    expect(summary.reconciliation).toMatchObject({ matches: true, ledgerThisProcess: { calls: 4, receiptedTokens: 6000, unreceiptedCalls: 0 } });
    expect(summary.attempts.sent).toBe(stub.seen.length);
    expect(summary.budget.callsStarted).toBe(4);
  });
});

describe('a run id is used once', () => {
  it('starting again on an existing run directory sends nothing and changes nothing', async () => {
    const first = await flow();
    const before = Object.fromEntries(fs.readdirSync(first.out, { recursive: true, encoding: 'utf8' }).filter(name => fs.statSync(path.join(first.out, name)).isFile())
      .map(name => [name, fs.readFileSync(path.join(first.out, name), 'utf8')]));
    const again = flowStub();
    await expect(runFlow({ mode: 'dry', runId: 'flow-test', outDir: first.out, maxAttempts: 5, maxTokens: 150_000, apiKey: KEY, provider: again.provider, input: stubInput() })).rejects.toThrow(/already has evidence|exists/);
    expect(again.seen).toHaveLength(0);
    for (const [name, text] of Object.entries(before)) expect(fs.readFileSync(path.join(first.out, name), 'utf8')).toBe(text);
  });
});
