import { afterEach, describe, expect, it, vi } from 'vitest';
import example from '../../public/data/ai-example.json';
import { changedStepIds, createRevisionSession, generateSession, loadSavedExample, revisePlan, sharedConditionPool } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('coach workbench', () => {
  it('only accepts the saved model sample when it is identified as such and the plans validate', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(example))
      .mockResolvedValueOnce(Response.json({ ...example, savedExample: false }))
      .mockResolvedValueOnce(Response.json({ ...example, session: { ...example.session, plans: [] } }));
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    const saved = await loadSavedExample(signal);
    expect(saved.savedExample).toBe(true);
    expect(saved.session.plans).toHaveLength(3);
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/data\/ai-example\.json$/), { signal });
    await expect(loadSavedExample(signal)).rejects.toThrow(/example/);
    await expect(loadSavedExample(signal)).rejects.toThrow();
  });

  it('sends unrestricted natural language and preserves real model errors', async () => {
    const prompt = '90 分钟十人应战，门将也在前场争角球，怎么避免被打空门？';
    const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'Another model task is still running.' }, { status: 409 }));
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    await expect(generateSession(prompt, signal)).rejects.toThrow('Another model task is still running.');
    expect(fetch).toHaveBeenCalledWith('/api/ai/generate', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ prompt }), signal,
    }));
  });

  it('keeps original and revised plans for another iteration, then stops at five', () => {
    const session = example.session as Parameters<typeof createRevisionSession>[0];
    const source = session.plans[0];
    const revision = { ...source, id: 'revised' };
    const four = createRevisionSession(session, source.id, revision);
    expect(four.plans.map(plan => plan.id)).toEqual([...session.plans.map(plan => plan.id), revision.id]);
    const next = { ...revision, id: 'second-revision' };
    const five = createRevisionSession(four, revision.id, next);
    expect(five.plans).toEqual([...four.plans, next]);
    expect(five.opponents).toBe(session.opponents);
    expect(five.scene).toBe(session.scene);
    expect(() => createRevisionSession(five, next.id, { ...next, id: 'third-revision' })).toThrow(/5/);
  });

  it('highlights numeric step changes while ignoring cosmetic step identifiers', () => {
    const session = example.session as Parameters<typeof createRevisionSession>[0];
    const original = session.plans[0];
    const renamed = original.steps.map(step => ({ ...step, id: 'new-' + step.id, after: step.after ? 'new-' + step.after : null }));
    expect(changedStepIds({ ...original, steps: renamed }, original).size).toBe(0);
    renamed[0].target = { ...renamed[0].target, x: renamed[0].target.x + 1 };
    expect(changedStepIds({ ...original, steps: renamed }, original)).toContain(renamed[0].id);
  });

  it('detects a mismatched pass error even when the condition counts and labels agree', () => {
    const pool = [{ opponentId: 'press', pace: 1, reaction: 0, passError: 0, seed: 8 }];
    expect(sharedConditionPool(pool, pool.map(sample => ({ ...sample })))).toBe(true);
    expect(sharedConditionPool(pool, [{ ...pool[0], passError: 0.01 }])).toBe(false);
  });

  it('transports typed coach constraints with a revision request', async () => {
    const session = example.session as Parameters<typeof createRevisionSession>[0];
    const constraints = [{ kind: 'avoid-action' as const, playerId: 7, action: 'shoot' as const, x: null, y: null, text: 'Home #7 must not shoot.' }];
    const condition = { opponentId: session.opponents[0].id, reaction: 0.2, pace: 1, passError: 0, seed: 3 };
    const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'stop here' }, { status: 400 }));
    vi.stubGlobal('fetch', fetch);
    await expect(revisePlan(session, session.plans[0].id, condition, new AbortController().signal, constraints)).rejects.toThrow('stop here');
    const sent = JSON.parse(fetch.mock.calls[0][1].body);
    expect(sent.constraints).toEqual(constraints);
    expect(sent.condition).toEqual(condition);
  });
});
