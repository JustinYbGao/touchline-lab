import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { MinimalPluginContextWithoutEnvironment, ViteDevServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixture, nominal, plan, step } from '../src/ai/fixtures';
import reviewed from '../docs/kiro-handoff/review-evidence/2026-11-28-diagnostic-false-rejection.json';
import keeperCase from '../docs/kiro-handoff/review-evidence/2026-11-28-goalkeeper-bound.json';
import { activeRevision, applyUpdate, createCase } from '../src/coach/case';
import { updateSituation } from '../src/coach/client';
import type { CoachConstraint, UpdateReply } from '../src/coach/contracts';
import { aiPlugin } from './plugin';
import { validateLocalRequest, validatePrompt, validateCondition } from './requests';

describe('local model boundary', () => {
  it('rejects cross-origin requests and DNS rebinding hosts', () => {
    expect(() => validateLocalRequest('127.0.0.1:5173', 'http://127.0.0.1:5173', 'same-origin')).not.toThrow();
    expect(() => validateLocalRequest('127.0.0.1:5173', 'https://other.example', 'cross-site')).toThrow();
    expect(() => validateLocalRequest('attacker.example:5173', undefined, undefined)).toThrow();
    expect(() => validateLocalRequest('localhost:5173', 'http://localhost:5174', undefined)).toThrow();
  });
  it('requires a substantive bounded coach description', () => {
    expect(validatePrompt({ prompt: '  7号在右路被两人夹击，需要找接应。  ' })).toBe('7号在右路被两人夹击，需要找接应。');
    expect(() => validatePrompt({ prompt: '' })).toThrow();
    expect(() => validatePrompt({ prompt: 'x'.repeat(6001) })).toThrow();
    expect(() => validatePrompt({ command: 'echo secret' })).toThrow();
  });
  it('rejects a tampered counterexample condition before asking the model', () => {
    expect(validateCondition({ opponentId: 'op-1', reaction: 0.2, pace: 1, passError: 0, seed: 1 }, ['op-1']).opponentId).toBe('op-1');
    expect(() => validateCondition({ opponentId: 'other', reaction: 0.2, pace: 1, passError: 0, seed: 1 }, ['op-1'])).toThrow();
    expect(() => validateCondition({ opponentId: 'op-1', reaction: 0.2, pace: 9, passError: 0, seed: 1 }, ['op-1'])).toThrow();
  });
});

const providerKey = 'test-server-key';
const ask = { prompt: '7号在右路被两人夹击，需要找接应。' };
type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>;

function localAiRequest() {
  const plugin = aiPlugin(providerKey);
  const hook = plugin.configureServer;
  if (typeof hook !== 'function') throw new Error('Missing configureServer hook');
  let middleware!: Middleware;
  hook.call({} as MinimalPluginContextWithoutEnvironment,
    { middlewares: { use: (handler: Middleware) => { middleware = handler; } } } as unknown as ViteDevServer);
  return async (route: 'generate' | 'revise' | `coach/${string}`, body: object) => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      method: 'POST', url: `/api/ai/${route}`, headers: { host: 'localhost:5173', 'content-type': 'application/json' },
    }) as unknown as IncomingMessage;
    let status = 0;
    let payload: unknown;
    const res = Object.assign(new EventEmitter(), {
      writeHead: (code: number) => { status = code; },
      end: (value: string) => { payload = JSON.parse(value); },
    }) as unknown as ServerResponse;
    await middleware(req, res, () => { throw new Error('Unexpected next()'); });
    return { status, payload };
  };
}

function completion(content: string, scale: number, model = 'actual-flash-id') {
  return Response.json({ model, choices: [{ finish_reason: 'stop', message: { content } }],
    ...(scale > 0 ? { usage: { prompt_tokens: scale * 100, completion_tokens: scale * 60,
      prompt_cache_hit_tokens: scale * 20, completion_tokens_details: { reasoning_tokens: scale * 30 } } } : {}),
  });
}

function submittedPrompt(upstream: ReturnType<typeof vi.fn<typeof fetch>>, attempt: number) {
  return JSON.parse(String(upstream.mock.calls[attempt][1]?.body)).messages[1].content;
}

afterEach(() => vi.unstubAllGlobals());

describe('coach workflow endpoints', () => {
  function repairPatch(session = fixture()): Omit<UpdateReply, 'meta'> {
    return { kind: 'correction', message: 'Repaired the actions.', questions: [], patch: {
      players: [], ball: null, focusId: null, constraints: null, facts: [], assumptions: [], addFacts: [], addAssumptions: [],
      plans: structuredClone(session.plans), opponents: structuredClone(session.opponents),
    } };
  }
  const discussRepair = (session = fixture()) => localAiRequest()('coach/discuss', {
    revisionId: 'v1', session, constraints: [], needsProgramRefresh: false, mode: 'repair', message: 'Repair the stalled actions.',
  });

  it.each(['description', 'step ID'] as const)('rejects a controlled repair that changes an opponent %s', field => {
    const result = repairPatch();
    result.patch!.plans[0].steps[0].start = 0.3;
    if (field === 'description') {
      result.patch!.opponents[0].title = 'Wait at halfway';
      result.patch!.opponents[0].summary = 'Defenders stay at halfway.';
    } else result.patch!.opponents[0].steps[0].id = 'renamed';
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async () => completion(JSON.stringify(result), 1)));
    return expect(discussRepair()).resolves.toMatchObject({ status: 400, payload: { error: expect.stringMatching(/preserve every opponent/) } });
  });

  it('records the server’s no-op repair explanation when the model only relabels home programs or steps', async () => {
    const session = fixture();
    const result = repairPatch(session);
    result.patch!.plans[0].title = 'New title';
    result.patch!.plans[0].summary = 'New summary';
    result.patch!.plans[0].steps[0].id = 'renamed';
    result.patch!.plans[0].steps[1].after = 'renamed';
    const request = localAiRequest();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      if (url === '/api/ai/coach/discuss') {
        const { status, payload } = await request('coach/discuss', JSON.parse(String(init?.body)));
        return Response.json(payload, { status });
      }
      return completion(JSON.stringify(result), 1);
    }));
    const before = createCase(session, 'Before repair', 'match-preparation');
    const message = 'Repair the stalled actions.';
    const reply = await updateSituation(activeRevision(before), message, 'repair');
    expect(reply).toMatchObject({ kind: 'explanation', patch: null, meta: { model: 'actual-flash-id' } });
    const after = applyUpdate(before, reply, message);
    expect(after.activeRevisionId).toBe(before.activeRevisionId);
    expect(after.revisions).toEqual(before.revisions);
    expect(after.messages.at(-1)?.text).toMatch(/no executable home instruction changed/i);
  });

  it('requires a complete update when the client requests a program refresh', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json({ kind: 'explanation', message: 'No change.', questions: [], patch: null })));
    const before = createCase(fixture(), 'Before refresh', 'match-preparation');
    await expect(updateSituation(activeRevision(before), 'Refresh the programs.', 'programs')).rejects.toThrow('needs an explicit patch');
  });

  it('requires a complete update when a repair changes a home program', async () => {
    const session = fixture();
    const result = repairPatch(session);
    result.patch!.plans[0].steps[0].start = 0.3;
    result.patch!.plans.pop();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json(result)));
    const before = createCase(session, 'Before repair', 'match-preparation');
    await expect(updateSituation(activeRevision(before), 'Repair the stalled actions.', 'repair')).rejects.toThrow('Refresh every existing program');
  });

  it('accepts an executable home change with the full opponent records intact', async () => {
    const session = fixture();
    const result = repairPatch(session);
    result.patch!.plans[0].steps[0].start = 0.3;
    // The shape is the same even when the model emits object keys in a different order.
    const { id, title, summary, steps } = result.patch!.opponents[0];
    result.patch!.opponents[0] = { steps, summary, title, id };
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async () => completion(JSON.stringify(result), 1)));
    const reply = await discussRepair(session);
    expect(reply).toMatchObject({ status: 200, payload: { kind: 'correction', patch: { opponents: session.opponents } } });
    const current = createCase(session, 'Before repair', 'match-preparation');
    const after = applyUpdate(current, reply.payload as UpdateReply, 'Repair the stalled actions.');
    expect(after.revisions).toHaveLength(2);
    expect(after.revisions[1].session.opponents).toEqual(after.revisions[0].session.opponents);
  });

  it('asks a clarification without inventing a complete situation', async () => {
    const result = { message: 'Where does your player receive the ball?', questions: ['Which player and area are we working on?'], session: null, constraints: [], resources: null };
    const upstream = vi.fn<typeof fetch>().mockImplementation(async () => completion(JSON.stringify(result), 1));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('coach/intake', { prompt: 'Help my team make better decisions.', purpose: 'match-preparation' })).toMatchObject({ status: 200, payload: result });
    expect(await localAiRequest()('coach/intake', { prompt: 'A'.repeat(2100), purpose: 'match-preparation', conversation: [{ role: 'coach', text: 'B'.repeat(3990) }, { role: 'assistant', text: 'Where is the player?' }] })).toMatchObject({ status: 200 });
    expect(await localAiRequest()('coach/intake', { prompt: '#7', purpose: 'match-preparation', conversation: [{ role: 'assistant', text: 'Which winger?' }] })).toMatchObject({ status: 200 });
  });
  it('retries an intake that moves a coach-placed player and passes the board into the correction', async () => {
    const session = fixture();
    const board = { players: fixture().scene.players.filter(player => [2, 13].includes(player.id)), focusId: 2 };
    session.scene.players.forEach(player => { player.vx = 0; player.vy = 0; });
    const valid = { session, message: 'Draft', questions: [], constraints: [], resources: null };
    const moved = structuredClone(valid);
    moved.session.scene.players.find(player => player.id === 13)!.x += 3;
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(moved), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(valid), 1));
    vi.stubGlobal('fetch', upstream);
    const reply = await localAiRequest()('coach/intake', { prompt: 'Look up before shooting.', purpose: 'match-preparation', board });
    expect(reply).toMatchObject({ status: 200, payload: { session: { scene: session.scene } } });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 0)).toContain(JSON.stringify(board));
    expect(submittedPrompt(upstream, 1)).toContain("Preserve the coach's board player exactly");
  });
  it('rejects an invalid board before spending a model request', async () => {
    const upstream = vi.fn<typeof fetch>(); vi.stubGlobal('fetch', upstream);
    const board = { players: [{ ...fixture().scene.players[1], x: -1 }], focusId: 2 };
    expect(await localAiRequest()('coach/intake', { prompt: 'Look up before shooting.', purpose: 'match-preparation', board })).toMatchObject({ status: 400 });
    expect(upstream).not.toHaveBeenCalled();
  });
  it('rejects stale programs before spending a model request on a brief', async () => {
    const upstream = vi.fn<typeof fetch>(); vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('coach/brief', { revisionId: 'v1', session: fixture(), constraints: [], needsProgramRefresh: true })).toMatchObject({ status: 400, payload: { error: expect.stringMatching(/refresh/i) } });
    expect(upstream).not.toHaveBeenCalled();
  });
  it('includes the previous clarification and selected option in the next discussion turn', async () => {
    const result = { kind: 'explanation', message: 'We were discussing away number 6.', questions: [], patch: null };
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(completion(JSON.stringify(result), 1)); vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('coach/discuss', { revisionId: 'v1', session: fixture(), constraints: [], needsProgramRefresh: false,
      mode: 'discussion', message: 'Yes, away number 6.', conversation: [{ role: 'coach', text: 'Make the midfielder close the lane earlier.' }, { role: 'assistant', text: 'Do you mean away number 6?' }], selection: { planId: 'safe' } })).toMatchObject({ status: 200, payload: result });
    expect(submittedPrompt(upstream, 0)).toContain('Make the midfielder close the lane earlier.');
    expect(submittedPrompt(upstream, 0)).toContain('Do you mean away number 6?');
    expect(submittedPrompt(upstream, 0)).toContain('"planId":"safe"');
    expect(submittedPrompt(upstream, 0)).toContain('"runs":96');
    expect(submittedPrompt(upstream, 0)).not.toContain('Synthetic positions');
  });
  it('recomputes evidence and corrects a fabricated citation before returning a brief', async () => {
    const result = { headline: 'Read the passing lane', verdict: 'conditional', summary: 'Compare passing with holding.', recommendations: [{ planId: 'sequence', instruction: 'Pass when the lane is open.', when: ['Receiver available'], watchFor: ['Cover defender'], avoidWhen: ['Lane closed'], tradeoff: 'Progression risks a turnover.', fallbackPlanId: 'safe', evidenceIds: ['sequence:representative'] }], questions: ['Can the receiver stay available?'] };
    const bad = structuredClone(result); bad.recommendations[0].evidenceIds = ['invented'];
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(bad), 1)).mockResolvedValueOnce(completion(JSON.stringify(result), 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('coach/brief', { revisionId: 'v1', session: fixture(), constraints: [], needsProgramRefresh: false, fakeMetrics: { success: 1 } })).toMatchObject({ status: 200, payload: { brief: result } });
    expect(submittedPrompt(upstream, 0)).toContain('48 inputs per option');            // the evidence was recomputed by the server (2 options x 48 shared inputs = 96 runs)
    expect(submittedPrompt(upstream, 0)).toMatch(/\[sequence:representative\] Representative run of \[sequence\]/);
    expect(submittedPrompt(upstream, 0)).not.toContain('fakeMetrics');
    expect(submittedPrompt(upstream, 1)).toContain('Unknown evidence ID: invented');
  });
});

describe('DeepSeek correction policy', () => {
  it.each([
    ['unparseable JSON', '{"plans":', 'valid'],
    ['a structurally invalid session', '{}', 'session.title'],
  ])('corrects %s once and totals usage from both responses', async (_label, content, clue) => {
    const session = fixture();
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(content, 1, 'first-attempt-id'))
      .mockResolvedValueOnce(completion(JSON.stringify(session), 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('generate', ask)).toMatchObject({
      status: 200, payload: { session, meta: { provider: 'DeepSeek API', model: 'actual-flash-id',
        usage: { inputTokens: 300, outputTokens: 180, cachedInputTokens: 60, reasoningTokens: 90, requests: 2 } } },
    });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 1)).toContain('The previous output failed validation.');
    expect(submittedPrompt(upstream, 1)).toContain(clue);
  });

  it('omits aggregate usage when one correction response lacks counters', async () => {
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion('{}', 0))
      .mockResolvedValueOnce(completion(JSON.stringify(fixture()), 2));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('generate', ask);
    expect(result).toMatchObject({ status: 200, payload: { meta: { model: 'actual-flash-id' } } });
    expect(result.payload).not.toHaveProperty('meta.usage');
  });

  it('returns a validation error after two invalid outputs', async () => {
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion('malformed', 1))
      .mockResolvedValueOnce(completion('{}', 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('generate', ask)).toMatchObject({
      status: 400, payload: { error: expect.stringContaining('The model plan failed execution validation') },
    });
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('does not spend the correction call on a provider HTTP error', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(new Response('raw upstream message with ' + providerKey, { status: 429 }));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('generate', ask);
    expect(result).toMatchObject({ status: 400, payload: { error: expect.stringContaining('rate limit') } });
    expect(JSON.stringify(result.payload)).not.toContain(providerKey);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it('corrects a revision that merely renames the original and records both responses', async () => {
    const session = fixture();
    session.scene.players.find(p => p.id === 13)!.y = 20;
    const renamed = structuredClone(session.plans[0]);
    renamed.id = 'revised'; renamed.title = 'Retitled';
    const invalid = { plan: renamed, changes: ['Retitled'], explanation: 'Title only' };
    const valid = structuredClone(invalid);
    valid.plan.steps[0].start = .25;
    valid.changes = ['Delayed first pass'];
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(invalid), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(valid), 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('revise', { session, planId: session.plans[0].id, condition: nominal })).toMatchObject({
      status: 200, payload: { revision: valid, meta: { model: 'actual-flash-id', usage: { inputTokens: 300, requests: 2 } } },
    });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 1)).toContain('A revision must change the actions');
  });
});

describe('typed coach constraints through the real revision route (provider stubbed at fetch; not live AI)', () => {
  const rule = (patch: Partial<CoachConstraint>): CoachConstraint => ({ kind: 'avoid-action', playerId: null, action: null, x: null, y: null, text: 'Rule.', ...patch });
  // Defender #13 stands in the first pass lane, so the original plan has a verified failure to revise.
  function failingSession() {
    const session = fixture();
    session.scene.players.find(p => p.id === 13)!.y = 20;
    return session;
  }
  const validRevision = (keep: 'no-third-pass' | 'normal') => {
    const first = step('first', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, start: .25, end: 4 });
    const second = keep === 'no-third-pass'
      ? step('second', 3, 'hold', { after: 'first', start: 0, end: 4 })
      : step('second', 3, 'pass', { target: { x: 39, y: 20 }, targetId: 4, after: 'first', start: 0, end: 4 });
    return { plan: plan('revised', first, second), changes: ['Changed the second action.'], explanation: 'Test revision.' };
  };

  it('sends the typed rules to the provider, corrects once after an avoid-action violation, then accepts the compliant revision', async () => {
    const session = failingSession();
    const constraints = [rule({ playerId: 3, action: 'pass', text: 'Home #3 must not pass.' }),
      rule({ kind: 'fixed-start', playerId: 2, x: 20, y: 20, text: 'Home #2 starts at the sketched spot.' })];
    const violating = validRevision('normal');           // structurally valid and substantively different, but #3 still passes
    const compliant = validRevision('no-third-pass');
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(violating), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(compliant), 2));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('revise', { session, planId: 'sequence', condition: nominal, constraints });
    expect(result).toMatchObject({ status: 200, payload: { revision: compliant, meta: { usage: { requests: 2 } } } });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 0)).toContain('COACH CONSTRAINTS');
    expect(submittedPrompt(upstream, 0)).toContain('"kind":"avoid-action"');
    expect(submittedPrompt(upstream, 0)).toContain('Home #3 must not pass.');
    expect(submittedPrompt(upstream, 1)).toContain('violates a coach constraint');
    expect(submittedPrompt(upstream, 1)).toContain('Home #3 must not pass.');
    expect((result.payload as { revision: typeof compliant }).revision.plan.steps.some(s => s.actorId === 3 && s.kind === 'pass')).toBe(false);
  });

  it('rejects the request, with no accepted candidate, when a feasible stay-behind-ball rule is still broken after the one correction', async () => {
    const session = failingSession();
    const behind = rule({ kind: 'stay-behind-ball', playerId: 1, text: 'The goalkeeper stays behind the ball.' });
    // Feasible: the goalkeeper starts at x=3 behind the ball at x=20, and the original plan never moves him.
    expect(session.scene.players.find(p => p.id === 1)!.x).toBeLessThan(session.scene.ball.x);
    expect(session.plans.find(p => p.id === 'sequence')!.steps.some(s => s.actorId === 1)).toBe(false);
    const goalkeeperRunsAhead = { plan: plan('revised', step('keep', 2, 'hold', { start: 0, end: 10 }),
      step('sweep', 1, 'move', { target: { x: 60, y: 34 }, start: 0, end: 10 })), changes: ['Added a goalkeeper run.'], explanation: 'The goalkeeper joins.' };
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(goalkeeperRunsAhead), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(goalkeeperRunsAhead), 2));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('revise', { session, planId: 'sequence', condition: nominal, constraints: [behind] });
    expect(result.status).toBe(400);
    expect((result.payload as { error: string }).error).toContain('The revised plan failed validation');
    expect((result.payload as { error: string }).error).toContain('The goalkeeper stays behind the ball.');
    expect(result.payload).not.toHaveProperty('revision');
    expect(upstream).toHaveBeenCalledTimes(2);      // one attempt plus exactly one correction
    expect(submittedPrompt(upstream, 1)).toContain('violates a coach constraint');
  });

  it('accepts the same goalkeeper-sweep revision when no rule forbids it (the rejection above comes from the typed rule)', async () => {
    const session = failingSession();
    const sweep = { plan: plan('revised', step('keep', 2, 'hold', { start: 0, end: 10 }), step('sweep', 1, 'move', { target: { x: 60, y: 34 }, start: 0, end: 10 })),
      changes: ['Added a goalkeeper run.'], explanation: 'The goalkeeper joins.' };
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(sweep), 1)));
    expect(await localAiRequest()('revise', { session, planId: 'sequence', condition: nominal, constraints: [] })).toMatchObject({ status: 200, payload: { revision: sweep } });
  });

  it('does not call the provider for malformed or unknown-player constraints', async () => {
    const session = failingSession();
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(completion('{}', 1));
    vi.stubGlobal('fetch', upstream);
    const call = (constraints: unknown) => localAiRequest()('revise', { session, planId: 'sequence', condition: nominal, constraints });
    expect((await call([{ kind: 'teleport', playerId: 2, action: null, x: null, y: null, text: 'x' }])).status).toBe(400);
    expect((await call([rule({ playerId: 999, action: 'pass', text: 'Unknown.' })])).status).toBe(400);
    expect((await call('not a list')).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe('a revision may not simply repeat another existing option (provider stubbed at fetch; not live AI)', () => {
  it('corrects a revision that copies a different option with new timing, then accepts a genuinely different plan', async () => {
    const session = fixture();
    session.scene.players.find(p => p.id === 13)!.y = 20;
    const copiesSafe = { plan: plan('revised', step('x', 2, 'hold', { start: .2, end: 3 })), changes: ['Held for a while.'], explanation: 'Same idea as the safe option.' };
    const different = { plan: plan('revised', step('first', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, start: .25, end: 4 }),
      step('second', 3, 'hold', { after: 'first', start: 0, end: 4 })), changes: ['Passed then held.'], explanation: 'A new sequence.' };
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(copiesSafe), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(different), 2));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('revise', { session, planId: 'sequence', condition: nominal });
    expect(result).toMatchObject({ status: 200, payload: { revision: different } });
    expect(submittedPrompt(upstream, 1)).toContain('repeats the actions of "safe"');
  });
});

describe('generation-time execution check on newly authored programs (provider stubbed at fetch; not live AI)', () => {
  // A run whose window (1 s) is far shorter than the 60 m it must cover, with a pass that depends on it: cannot execute whatever the opponents do (proven by the movement bound).
  const brokenPlan = () => plan('broken', step('run', 2, 'carry', { target: { x: 80, y: 20 }, start: 0, end: 1 }),
    step('then-pass', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'run', start: 0, end: 9 }));
  const withPlan = (replacement: ReturnType<typeof plan>) => { const session = fixture(); session.plans = [replacement, session.plans[1]]; return session; };
  const clarification = { message: 'Which player has the ball?', questions: ['Who has the ball?'], session: null, constraints: [], resources: null };

  it('generate: corrects one unexecutable program once, naming the step, then returns the fixed session', async () => {
    const good = fixture();
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(withPlan(brokenPlan())), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(good), 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('generate', ask)).toMatchObject({ status: 200, payload: { session: good } });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 1)).toContain('cannot execute as written');
    expect(submittedPrompt(upstream, 1)).toContain('Step "run" (home #2 carry, window 0-1 s)');
    expect(submittedPrompt(upstream, 1)).toContain('Do not change player positions or opponent programs');
  });

  it('generate: stays bounded. Two unexecutable answers fail the request after exactly two provider calls', async () => {
    const bad = JSON.stringify(withPlan(brokenPlan()));
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(bad, 1)).mockResolvedValueOnce(completion(bad, 2));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('generate', ask);
    expect(result.status).toBe(400);
    expect((result.payload as { error: string }).error).toContain('The model plan failed execution validation');
    expect((result.payload as { error: string }).error).toContain('Step "run"');
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('generate: accepts a deliberate possession hold and a guarded branch on the first answer (no correction)', async () => {
    const intentional = plan('shield-then-release',
      step('shield', 2, 'carry', { target: { x: 22, y: 20 }, start: 0, end: 3 }),
      step('wait', 2, 'hold', { after: 'shield', start: 0, end: 4 }),
      step('release', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'wait', start: 0, end: 8 }),
      step('if-blocked', 2, 'pass', { target: { x: 39, y: 20 }, targetId: 4, condition: 'lane_blocked', radius: 2, start: 0, end: 8 }));
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(withPlan(intentional)), 1));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('generate', ask)).toMatchObject({ status: 200 });
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it('revise: corrects an unexecutable revised plan once and returns the executable one', async () => {
    const session = fixture();
    session.scene.players.find(p => p.id === 13)!.y = 20;
    const bad = { plan: plan('revised', step('run', 2, 'carry', { target: { x: 80, y: 20 }, start: 0, end: 1 }),
      step('then-pass', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'run', start: 0, end: 9 })), changes: ['Added a run.'], explanation: 'Run first.' };
    const good = { plan: plan('revised', step('first', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, start: .25, end: 4 }), step('second', 3, 'hold', { after: 'first', start: 0, end: 4 })), changes: ['Pass then hold.'], explanation: 'Simpler.' };
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(bad), 1)).mockResolvedValueOnce(completion(JSON.stringify(good), 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('revise', { session, planId: 'sequence', condition: nominal })).toMatchObject({ status: 200, payload: { revision: good } });
    expect(submittedPrompt(upstream, 1)).toContain('cannot execute as written');
    expect(submittedPrompt(upstream, 1)).toContain('Step "run"');
  });

  it('intake: a clarification with no session bypasses the program check; a drafted scene with a broken program is corrected once', async () => {
    const asked = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(clarification), 1));
    vi.stubGlobal('fetch', asked);
    const body = { prompt: ask.prompt, purpose: 'match-preparation', conversation: [] };
    expect(await localAiRequest()('coach/intake', body)).toMatchObject({ status: 200, payload: { session: null, questions: ['Who has the ball?'] } });
    expect(asked).toHaveBeenCalledTimes(1);
    // The intake schema wants explicit velocities on every player.
    const drafted = (session: ReturnType<typeof fixture>) => ({ message: 'Draft ready.', questions: [], constraints: [], resources: null,
      session: { ...session, scene: { ...session.scene, players: session.scene.players.map(player => ({ ...player, vx: 0, vy: 0 })) } } });
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(drafted(withPlan(brokenPlan()))), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(drafted(fixture())), 2));
    vi.stubGlobal('fetch', upstream);
    expect(await localAiRequest()('coach/intake', body)).toMatchObject({ status: 200, payload: { session: { plans: [{ id: 'sequence' }, { id: 'safe' }] } } });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 1)).toContain('Step "run"');
  });

  it('program refresh: a refreshed program that cannot execute at the new positions is corrected once', async () => {
    const current = fixture();
    const patch = (plans: ReturnType<typeof plan>[]) => ({ kind: 'correction', message: 'Refreshed.', questions: [],
      patch: { players: [], ball: null, focusId: null, facts: [], addFacts: [], assumptions: [], addAssumptions: [], plans, opponents: current.opponents, constraints: null } });
    const upstream = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completion(JSON.stringify(patch([{ ...brokenPlan(), id: 'sequence' }, current.plans[1]])), 1))
      .mockResolvedValueOnce(completion(JSON.stringify(patch(current.plans)), 2));
    vi.stubGlobal('fetch', upstream);
    const body = { revisionId: 'v1', session: current, constraints: [], needsProgramRefresh: true, mode: 'programs', message: 'Refresh the programs.' };
    expect(await localAiRequest()('coach/discuss', body)).toMatchObject({ status: 200 });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(submittedPrompt(upstream, 1)).toContain('Step "run"');
  });
});

describe('executable programs recorded by the review are admitted without a corrective provider call (provider stubbed at fetch; not live AI)', () => {
  it.each(reviewed.cases)('generate: "$name" is accepted on the first answer', async recordedCase => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(recordedCase.session), 1));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('generate', ask);
    expect(result.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);                                    // no correction request was made or paid for
    expect(JSON.stringify((result.payload as { session: unknown }).session)).toContain(recordedCase.planId);
    expect((result.payload as { meta: { usage: { requests: number } } }).meta.usage.requests).toBe(1);
  });
});

describe('the goalkeeper case recorded by the review is admitted without a corrective provider call (provider stubbed at fetch; not live AI)', () => {
  it('generate: "keeper-release" is accepted on the first answer, with one provider request', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(JSON.stringify(keeperCase.session), 1));
    vi.stubGlobal('fetch', upstream);
    const result = await localAiRequest()('generate', ask);
    expect(result.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(JSON.stringify((result.payload as { session: unknown }).session)).toContain(keeperCase.planId);
    expect((result.payload as { meta: { usage: { requests: number } } }).meta.usage.requests).toBe(1);
  });
});
