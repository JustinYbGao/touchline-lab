// What the coach sees on the brief page, rendered with the real component for each state. The data is the FROZEN live case and the recorded AI brief of
// latency-brief-pair-1. This checks which sentences appear, in which option, and when they must not: it makes no claim about whether the AI text is right.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import liveExport from '../../../docs/kiro-handoff/review-evidence/review-2026-11-29-live-case.json';
import fastCell from '../../../docs/kiro-handoff/review-evidence/kiro-latency-brief-pair-1-fast-cell.json';
import { ENGINE_VERSION, type CaseRevision, type CoachAnalysis, type CoachingBrief } from '../contracts';
import { activeRevision, recordAnalysis } from '../case';
import { buildCoachAnalysis } from '../evidence';
import { importCase } from '../storage';
import { Brief } from './Brief';

const frozen = importCase(JSON.stringify(liveExport));
const base = activeRevision(frozen);
const analysis: CoachAnalysis = buildCoachAnalysis(base.session, base.constraints, base.id);
const rawFast = (fastCell as unknown as { result: { brief: CoachingBrief } }).result.brief;
const withBrief = (revision: CaseRevision, brief?: CoachingBrief): CaseRevision => brief
  ? { ...revision, brief: { value: brief, meta: revision.brief!.meta, engineVersion: ENGINE_VERSION } } : { ...revision, brief: undefined };
const noop = () => {};
const html = (revision: CaseRevision, options: { analysis?: CoachAnalysis; busy?: boolean; canGenerate?: boolean } = {}) =>
  renderToStaticMarkup(<Brief revision={revision} analysis={options.analysis} busy={options.busy ?? false} canGenerate={options.canGenerate ?? true} generate={noop} notes={noop} open={vi.fn()} />);
/** The markup of one option's block. Options are `<li class="coach-sim-plan" data-plan-id=...>` blocks. */
const planBlock = (markup: string, planId: string) => {
  const start = markup.indexOf(`data-plan-id="${planId}"`);
  expect(start).toBeGreaterThan(-1);
  return markup.slice(start, markup.indexOf('</li>', start));            // the option's own <li>: nothing from the next option or the notes below
};
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

describe('facts with no AI brief', () => {
  const markup = html(withBrief(base), { analysis });
  it('are shown before any brief exists, alongside the prompt to generate one', () => {
    expect(text(markup)).toContain('What the tests show');
    expect(text(markup)).toContain('Generate a coaching brief');
    expect(text(markup)).toContain('computed, not written by AI');
  });
  it('the stall sentence sits in the turn option only, with that option\'s own counts, and the other options carry none', () => {
    expect(text(planBlock(markup, 'p1-turn-left'))).toContain('Retained the ball in 24 of 48 runs; lost it in 24; no shots.');
    expect(text(planBlock(markup, 'p1-turn-left'))).toContain('All 24 retained runs stalled.');
    expect(text(planBlock(markup, 'p2-bounce-back'))).toContain('Retained the ball in 20 of 48 runs; lost it in 28; no shots.');
    expect(text(planBlock(markup, 'p2-bounce-back'))).not.toMatch(/stalled/);
    expect(text(planBlock(markup, 'p3-third-player'))).not.toMatch(/stalled/);
    expect((text(markup).match(/retained runs stalled/g) ?? []).length).toBe(1);
  });
  it('are still shown while a brief is being generated', () => {
    expect(text(html(withBrief(base), { analysis, busy: true }))).toContain('All 24 retained runs stalled.');
  });
  it('are shown from the saved evidence alone, without a fresh analysis (a reopened case)', () => {
    const stored = activeRevision(recordAnalysis(importCase(JSON.stringify(liveExport)), analysis));
    expect(stored.evidence).toBeDefined();
    const markup = html({ ...stored, brief: undefined });
    expect(text(planBlock(markup, 'p1-turn-left'))).toContain('All 24 retained runs stalled.');
    expect(text(planBlock(markup, 'p2-bounce-back'))).toContain('Retained the ball in 20 of 48 runs');
  });
});

describe('facts beside an AI brief', () => {
  const markup = html(withBrief(base, rawFast), { analysis });
  it('the recorded AI text never mentions a stall, and the page still states it for the right option', () => {
    expect(JSON.stringify(rawFast)).not.toMatch(/\bstall/i);                 // the AI omission of pair 1 is unchanged
    expect(text(planBlock(markup, 'p1-turn-left'))).toContain('All 24 retained runs stalled.');
  });
  it('the AI part is labelled as AI-written advice, and untested changes are said to be untested', () => {
    expect(text(markup)).toContain('Coaching advice Written by AI from the results above. Any change it suggests has not been simulated yet.');
  });
  it('the facts card comes before the AI text, and the AI text is not altered by it', () => {
    expect(markup.indexOf('What the tests show')).toBeLessThan(markup.indexOf('The decision'));
    expect(text(markup)).toContain(rawFast.headline);
    expect(text(markup)).toContain('they retain possession against the cover program (oB)');      // the wrong sentence is shown exactly as written: no silent rewrite
  });
});

describe('facts that must not be shown', () => {
  it('no evidence at all: no facts card and no numbers', () => {
    const none = { ...base, evidence: undefined, brief: undefined };
    const markup = html(none, { canGenerate: false });
    expect(text(markup)).not.toContain('What the tests show');
    expect(text(markup)).not.toMatch(/Retained the ball in/);
  });
  it('the situation changed after the tests: the numbers are withheld and the page says why', () => {
    const markup = html({ ...withBrief(base, rawFast), needsProgramRefresh: true }, { analysis });
    expect(text(markup)).toContain('The situation changed after these tests');
    expect(text(markup)).not.toMatch(/Retained the ball in|retained runs stalled/);
  });
  it('an analysis that belongs to another version of the case is not shown as this one\'s', () => {
    const markup = html(withBrief(base, rawFast), { analysis: { ...analysis, revisionId: 'another-version' } });
    expect(text(markup)).toContain('another version of this case');
    expect(text(markup)).not.toMatch(/Retained the ball in/);
  });
  it('an older engine: withheld', () => {
    expect(text(html(withBrief(base, rawFast), { analysis: { ...analysis, engineVersion: 'touchline-program-executor-v1' } }))).toContain('simulation engine changed');
  });
  it('a stale brief still offers a refresh and shows no facts card of its own accord', () => {
    const stale = { ...base, brief: { ...base.brief!, engineVersion: 'touchline-program-executor-v1' }, evidence: undefined };
    const markup = html(stale, { canGenerate: true });
    expect(text(markup)).toContain('This brief needs a refresh');
    expect(text(markup)).not.toMatch(/Retained the ball in/);
  });
});

describe('plain wording', () => {
  it('uses team and shirt numbers, never internal ids or the simulator\'s "Number 6" phrasing', () => {
    const shown = text(html(withBrief(base), { analysis }));
    expect(shown).toContain('What each step did');
    expect(shown).not.toMatch(/Number \d|Opponent number/);
    expect(shown).not.toMatch(/\bid 1\d\d\b/);
  });
});
