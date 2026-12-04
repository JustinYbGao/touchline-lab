import { describe, expect, it } from 'vitest';
import { handleCoachTask } from './coach';
import { createReviewInput, illustrativeDevelopment, reviewScope } from '../src/coach/development';
import { fixture } from '../src/ai/fixtures';
import type { ModelMeta } from '../src/ai/contracts';

const meta: ModelMeta = { provider: 'test', model: 'test', generatedAt: '2026-11-24', elapsedMs: 1, requestId: 'test' };
function runner(output: unknown, inspect: (prompt: string) => void = () => {}) {
  return async <T>(_schema: object, prompt: (correction?: string) => string, validate: (value: unknown) => T) => {
    inspect(prompt()); return { result: validate(output), meta };
  };
}
describe('grounded development endpoints', () => {
  it('extracts real note excerpts and does not require a hypothetical board', async () => {
    const { id: _id, status: _status, revisionId: _revision, ...moment } = illustrativeDevelopment().moments[0];
    const result = await handleCoachTask('/api/ai/coach/extract-observations', { notes: moment.quote }, runner({ moments: [moment] }), new AbortController().signal);
    expect(result).toEqual({ moments: [moment], meta });
    await expect(handleCoachTask('/api/ai/coach/extract-observations', { notes: moment.quote }, runner({ moments: [{ ...moment, quote: 'Invented event' }] }), new AbortController().signal)).rejects.toThrow(/excerpt/);
  });
  it('identifies a legacy illustrative line for extraction without changing the source notes', async () => {
    const { id: _id, status: _status, revisionId: _revision, ...moment } = illustrativeDevelopment().moments[0];
    const legacyLine = `12:14 ${moment.quote}`;
    const notes = `${legacyLine}\n45:10 In the league match, #7 stayed wide to receive.`;
    const result = await handleCoachTask('/api/ai/coach/extract-observations', { notes }, runner({ moments: [moment] }, prompt => {
      expect(prompt).toContain(`These exact lines are from a built-in fictional example.`);
      expect(prompt).toContain(JSON.stringify([legacyLine]));
      expect(prompt).toContain(`NOTES:\n${notes}`);
    }), new AbortController().signal);
    expect(result).toEqual({ moments: [moment], meta });
  });
  it('computes source-separated assessed counts and does not use client totals', async () => {
    const d = illustrativeDevelopment();
    d.moments = d.moments.slice(0, 2); d.moments[1].status = 'draft';
    const review = { headline: 'Need more evidence', summary: 'One illustrative moment', hypotheses: [{ title: 'Inside cue', explanation: 'Investigate', category: 'decision', supportIds: [d.moments[0].id], challengeIds: [], checkNext: 'Vary the inside lane' }], trainingFocus: ['Read the lane'], playerQuestion: 'What did you see?', limitations: ['Illustrative only'] };
    const evidence = createReviewInput(d);
    const result = await handleCoachTask('/api/ai/coach/review-development', { evidence }, runner(review, prompt => {
      expect(prompt).not.toContain(d.moments[1].id);
      expect(prompt).toContain('"assessed":0,"positive":0,"unknown":1');
      expect(prompt).toContain('"match":{"total":0');
      expect(prompt).toMatch(/recent.*subset/i);
      expect(prompt).toMatch(/whole-history/);
    }), new AbortController().signal);
    expect(result).toEqual({ review, meta, scope: reviewScope(evidence) });
  });
  it('does not call the model to review an empty or wholly draft notebook', async () => {
    const d = illustrativeDevelopment(); d.moments.forEach(m => { m.status = 'draft'; });
    let called = false;
    await expect(handleCoachTask('/api/ai/coach/review-development', { evidence: createReviewInput(d) }, runner({}, () => { called = true; }), new AbortController().signal)).rejects.toThrow(/Confirm/);
    expect(called).toBe(false);
  });
  it('rejects client aggregates and citations to evidence outside the supplied window', async () => {
    const d = illustrativeDevelopment();
    const omitted = d.moments[0].id;
    d.moments = Array.from({ length: 21 }, (_, i) => ({ ...d.moments[0], id: i === 0 ? omitted : `m${i}` }));
    const evidence = createReviewInput(d);
    const review = { headline: 'Need more evidence', summary: 'Recent evidence', hypotheses: [{ title: 'Inside cue', explanation: 'Investigate', category: 'decision', supportIds: [omitted], challengeIds: [], checkNext: 'Vary the inside lane' }], trainingFocus: ['Read the lane'], playerQuestion: 'What did you see?', limitations: ['Illustrative only'] };
    const signal = new AbortController().signal;
    let called = false;
    await expect(handleCoachTask('/api/ai/coach/review-development', { evidence: { ...evidence, counts: { assessed: 999 } } }, runner(review, () => { called = true; }), signal)).rejects.toThrow(/unexpected counts/);
    expect(called).toBe(false);
    await expect(handleCoachTask('/api/ai/coach/review-development', { evidence }, runner(review, prompt => {
      expect(prompt).not.toContain(omitted);
    }), signal)).rejects.toThrow(/evidence ID/);
  });
  it('supplies executed blockers when asking the model to repair a program', async () => {
    const s = fixture(); s.plans[0].steps[0].actorId = 4;
    const patch = { players: [], ball: null, focusId: null, facts: [], addFacts: [], assumptions: [], addAssumptions: [], plans: s.plans, opponents: s.opponents, constraints: null };
    await handleCoachTask('/api/ai/coach/discuss', { revisionId: 'v1', session: s, constraints: [], needsProgramRefresh: true, mode: 'programs', message: 'Repair the sequence' }, runner({ kind: 'correction', message: 'Repair', questions: [], patch }, prompt => {
      expect(prompt).toContain('ACTUAL EXECUTION DIAGNOSTICS');
      expect(prompt).toContain('"blocker":"no-ball"');
      expect(prompt).toContain('"status":"not-started"');
    }), new AbortController().signal);
  });
  it('rejects a repair that changes the defence to improve an attacking result', async () => {
    const s = fixture();
    const opponents = structuredClone(s.opponents); opponents[0].steps[0].end += 1;
    const patch = { players: [], ball: null, focusId: null, facts: [], addFacts: [], assumptions: [], addAssumptions: [], plans: s.plans, opponents, constraints: null };
    await expect(handleCoachTask('/api/ai/coach/discuss', { revisionId: 'v1', session: s, constraints: [], needsProgramRefresh: false, mode: 'repair', message: 'Repair' },
      runner({ kind: 'correction', message: 'Changed defenders', questions: [], patch }), new AbortController().signal)).rejects.toThrow(/preserve every opponent/);
  });
});
