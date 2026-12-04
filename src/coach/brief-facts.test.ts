// The program-stated facts of the brief, on the FROZEN live case (a recorded run of 2026-11-29: three options, 48 shared inputs, every option has a counterexample).
// Expected counts below are the executor's own results for that case, written down so a change in how facts are derived shows up as a failing number.
import { describe, expect, it } from 'vitest';
import liveExport from '../../docs/kiro-handoff/review-evidence/review-2026-11-29-live-case.json';
import { ENGINE_VERSION } from './contracts';
import { activeRevision, movePlayer, recordAnalysis } from './case';
import { buildCoachAnalysis } from './evidence';
import { importCase } from './storage';
import { describeSimulation, eventText, factsLines, factsSource, simulationFacts, stallFact, type FactsSource } from './brief-facts';

const frozen = importCase(JSON.stringify(liveExport));
const revision = activeRevision(frozen);
const analysis = buildCoachAnalysis(revision.session, revision.constraints, revision.id);
const facts = simulationFacts(revision, analysis);
const plan = (id: string) => facts.plans.find(item => item.planId === id)!;
const trace = (id: string) => facts.traces.find(item => item.id === id)!;
const allText = JSON.stringify(facts);

describe('stall disclosure comes from the executor counts', () => {
  it('the frozen case: every run the turn option kept was a stalled run, and only that option says so', () => {
    expect(plan('p1-turn-left')).toMatchObject({ samples: 48, retained: 24, stalled: 24, turnovers: 24, shots: 0, stall: { status: 'all', sentence: 'All 24 retained runs stalled.' } });
    expect(plan('p3-third-player')).toMatchObject({ retained: 24, stalled: 0, turnovers: 24, stall: { status: 'none', sentence: null } });
    expect(plan('p2-bounce-back')).toMatchObject({ retained: 20, stalled: 0, turnovers: 28, stall: { status: 'none', sentence: null } });
  });
  it('the numbers are the executor\'s, not constants: they follow the analysis they were built from', () => {
    for (const result of analysis.batch.results) {
      const item = plan(result.plan.id);
      expect([item.samples, item.retained, item.stalled, item.turnovers, item.shots]).toEqual([result.samples, result.retained, result.stalled, result.turnovers, result.shots]);
    }
  });
  it('the sentence names the real count in each case: all, some, none, nothing retained', () => {
    expect(stallFact(24, 24)).toEqual({ status: 'all', sentence: 'All 24 retained runs stalled.' });
    expect(stallFact(1, 1)).toEqual({ status: 'all', sentence: 'All 1 retained run stalled.' });
    expect(stallFact(10, 4)).toEqual({ status: 'some', sentence: '4 of 10 retained runs stalled.' });
    expect(stallFact(10, 0)).toEqual({ status: 'none', sentence: null });                 // no warning is invented
    expect(stallFact(0, 0)).toEqual({ status: 'not-applicable', sentence: null });        // nothing was retained, so nothing could stall
  });
  it('another case with other counts gets its own sentence and attribution, with no number or plan id carried over', () => {
    const source: FactsSource = factsSource(analysis);
    const edited: FactsSource = { ...source, plans: source.plans.map(item => item.planId === 'p2-bounce-back' ? { ...item, retained: 10, stalled: 4 } : item.planId === 'p3-third-player' ? { ...item, retained: 7, stalled: 7 } : { ...item, stalled: 0 }) };
    const described = describeSimulation(revision.session, edited).plans;
    expect(Object.fromEntries(described.map(item => [item.planId, item.stall.sentence]))).toEqual({ 'p1-turn-left': null, 'p3-third-player': 'All 7 retained runs stalled.', 'p2-bounce-back': '4 of 10 retained runs stalled.' });
    expect(described.map(item => item.planId)).toEqual(revision.session.plans.map(item => item.id));       // the order the coach authored, not a ranking
  });
  it('a plan that retained the ball in no run says so plainly, with no stall count and no rate', () => {
    const source = factsSource(analysis);
    const none = describeSimulation(revision.session, { ...source, plans: source.plans.map(item => ({ ...item, retained: 0, stalled: 0 })) }).plans[0];
    expect(none.summary).toBe('Retained the ball in 0 of 48 runs; lost it in 24; no shots.');
    expect(none.stall.sentence).toBeNull();
  });
  it('per-opponent lines state only what the executor counted: lost balls and shots, never a derived "kept" figure', () => {
    for (const item of plan('p2-bounce-back').byOpponent!) expect(item.sentence).not.toMatch(/kept|retain/i);
    expect(plan('p2-bounce-back').byOpponent!.map(item => [item.id, item.turnovers])).toEqual([['oA-press-screen', 24], ['oB-cover-third-lane', 4]]);
  });
});

describe('traces keep their own facts', () => {
  const step = (id: string, stepId: string) => trace(id).steps.find(item => item.stepId === stepId)!;
  it('the bounce option: in the representative trace the pass to #8 was completed, in the counterexample it did not run, and the two are not merged', () => {
    expect(step('p2-bounce-back:representative', 'p2-pass-8')).toMatchObject({ completed: true, started: true, text: 'home #4 pass to home #8: completed' });
    expect(step('p2-bounce-back:counterexample', 'p2-pass-8')).toMatchObject({ completed: false, started: false, text: 'home #4 pass to home #8: did not run (its cue was not met)' });
    expect(trace('p2-bounce-back:representative').summary).toBe('3.4 s: away #6 wins the ball.');
    expect(trace('p2-bounce-back:counterexample').summary).toBe('2.0 s: away #6 wins the ball.');
  });
  it('the third-player option: the pass to #8 was completed in both traces, #6 won the ball at different times, and the pass to #10 never started', () => {
    for (const id of ['p3-third-player:representative', 'p3-third-player:counterexample']) {
      expect(step(id, 'p3-pass-8').completed).toBe(true);
      expect(step(id, 'p3-pass-10')).toMatchObject({ completed: false, started: false, status: 'not-started', blocker: 'dependency' });
      expect(trace(id).ending?.text).toBe('away #6 wins the ball');
    }
    expect(trace('p3-third-player:representative').ending?.time).toBeCloseTo(3.235, 2);
    expect(trace('p3-third-player:counterexample').ending?.time).toBeCloseTo(2.565, 2);
  });
  it('the turn option: the carry ran, the pass to #8 was skipped by its cue, and the fallback pass was intercepted', () => {
    const id = 'p1-turn-left:representative';
    expect(step(id, 'p1-carry-turn').completed).toBe(true);
    expect(step(id, 'p1-pass-8').text).toBe('home #6 pass to home #8: did not run (its cue was not met)');
    expect(trace(id).ending).toMatchObject({ text: 'away #6 intercepts the pass' });
  });
  it('players are named by team and shirt number: the internal id 106 is away #6, and no internal id leaks into any sentence', () => {
    expect(trace('p3-third-player:representative').events.map(event => event.text)).toContain('away #6 wins the ball');
    expect(allText).not.toMatch(/\b10[1-9]\b|\b11[01]\b/);
    expect(allText).not.toMatch(/Number \d|Opponent number/);
  });
  it('the opponent and the exact input of each trace are stated, so a trace is never described as typical', () => {
    expect(trace('p2-bounce-back:counterexample').opponent).toMatchObject({ id: 'oA-press-screen', reaction: 0 });
    expect(trace('p2-bounce-back:representative').opponent?.id).toBe('oA-press-screen');
  });
  it('an unknown player id is reported as unknown, not guessed', () => {
    const source = factsSource(analysis);
    const broken: FactsSource = { ...source, evidence: source.evidence.map(item => item.id === 'p3-third-player:representative' ? { ...item, events: item.events.map(event => event.type === 'tackle' ? { ...event, playerId: 9999 } : event) } : item) };
    const text = JSON.stringify(describeSimulation(revision.session, broken).traces);
    expect(text).toContain('an unknown player (id 9999) wins the ball');
  });
});

describe('a run told twice is told once', () => {
  it('the weakest run that is the representative run is marked as the same run, not narrated again', () => {
    for (const id of ['p1-turn-left', 'p2-bounce-back', 'p3-third-player']) expect(trace(`${id}:worst`).sameRunAs).toBe(`${id}:representative`);
    for (const id of ['p1-turn-left', 'p2-bounce-back', 'p3-third-player']) { expect(trace(`${id}:representative`).sameRunAs).toBeNull(); expect(trace(`${id}:counterexample`).sameRunAs).toBeNull(); }
  });
  it('two runs that only look alike are not merged: the same input and events are required', () => {
    expect(trace('p2-bounce-back:counterexample').steps.map(item => item.text)).not.toEqual(trace('p2-bounce-back:representative').steps.map(item => item.text));
  });
});

describe('what is shown when the measurements cannot be trusted', () => {
  it('no evidence at all: no numbers, a prompt to run the tests (and not a row of zeros)', () => {
    const bare = { ...revision, evidence: undefined };
    const shown = simulationFacts(bare);
    expect(shown).toMatchObject({ status: 'none', plans: [], traces: [] });
    expect(shown.notice).toMatch(/Run the tests/);
  });
  it('the stored manifest gives the same plan numbers and traces as the live analysis, without per-opponent lines', () => {
    const stored = recordAnalysis(frozen, analysis);
    const fromManifest = simulationFacts(activeRevision(stored));
    expect(fromManifest.status).toBe('current');
    expect(fromManifest.plans.map(item => ({ ...item, byOpponent: null }))).toEqual(facts.plans.map(item => ({ ...item, byOpponent: null })));
    expect(fromManifest.traces).toEqual(facts.traces);
    expect(fromManifest.plans.every(item => item.byOpponent === null)).toBe(true);
  });
  it('the situation changed after the tests: the old numbers are withheld, with the reason', () => {
    const shown = simulationFacts({ ...revision, needsProgramRefresh: true }, analysis);
    expect(shown).toMatchObject({ status: 'stale', plans: [], traces: [] });
    expect(shown.notice).toMatch(/situation changed/i);
  });
  it('an older engine: withheld', () => {
    expect(simulationFacts(revision, { ...analysis, engineVersion: 'touchline-program-executor-v1' })).toMatchObject({ status: 'stale', plans: [] });
    expect(ENGINE_VERSION).not.toBe('touchline-program-executor-v1');
  });
  it('switching to another version of the case, or moving a player, never shows the previous numbers', () => {
    const moved = movePlayer(frozen, revision.session.scene.players.find(player => player.team === 'home' && player.number === 6)!.id, { x: 50, y: 30 });
    const next = activeRevision(moved);
    expect(next.id).not.toBe(revision.id);
    const withOldAnalysis = simulationFacts(next, analysis);                 // the previous analysis handed to the new version
    expect(withOldAnalysis).toMatchObject({ status: 'stale', plans: [], traces: [] });
    expect(JSON.stringify(withOldAnalysis)).not.toMatch(/\d+ of \d+ runs/);
    expect(simulationFacts(next)).toMatchObject({ status: 'none' });         // and the new version carries no evidence of its own
  });
  it('a plan excluded by a coach constraint is marked, and its numbers are still those of its runs', () => {
    const constrained = simulationFacts(revision, { ...analysis, violations: [{ planId: 'p2-bounce-back', constraint: 'x', condition: null, time: null }] });
    expect(constrained.plans.find(item => item.planId === 'p2-bounce-back')!.excluded).toBe(true);
    expect(constrained.plans.find(item => item.planId === 'p1-turn-left')!.excluded).toBe(false);
    expect(factsLines(constrained)).toContain('Excluded by a coach constraint.');
  });
});

describe('the same sentences everywhere', () => {
  it('the text lines used by tests and records carry the stall sentence for the plan that has it, once, and next to the right plan', () => {
    const lines = factsLines(facts);
    const at = lines.findIndex(line => line.startsWith('Turn away from the right-shoulder press:'));
    expect(lines[at + 1]).toBe('All 24 retained runs stalled.');
    expect(lines.filter(line => /retained runs stalled/.test(line))).toHaveLength(1);
  });
});

describe('a step that started is not a step that never ran', () => {
  const step = (id: string, stepId: string) => trace(id).steps.find(item => item.stepId === stepId)!;
  it('the frozen intercepted pass: attempted at 1.8 s, intercepted, not completed, and never described as "did not run"', () => {
    const fact = step('p1-turn-left:representative', 'p1-pass-4-alt');
    expect(fact).toMatchObject({ status: 'unfinished', blocker: 'pass-incomplete', started: true, completed: false });
    expect(fact.text).toMatch(/started at 1\.8 s/);
    expect(fact.text).not.toMatch(/did not run|did not start/);
    const events = trace('p1-turn-left:representative').events.map(event => event.text);
    expect(events).toContain('home #6 passes to home #4');
    expect(events).toContain('away #6 intercepts the pass');
  });
  it('a pass skipped by its cue stays "did not run" and is not started', () => {
    expect(step('p1-turn-left:representative', 'p1-pass-8')).toMatchObject({ started: false, completed: false, text: 'home #6 pass to home #8: did not run (its cue was not met)' });
  });
  it('completed means the step finished, nothing more', () => {
    expect(step('p1-turn-left:representative', 'p1-carry-turn')).toMatchObject({ started: true, completed: true });
  });
});

describe('an "incomplete" event is not always a pass that missed a teammate', () => {
  const session = revision.session;
  const event = (message: string) => ({ time: 10, type: 'incomplete', message, playerId: undefined }) as never;
  it('a carry that ran out of time says only that the sequence did not complete: no pass, no teammate, no winner', () => {
    const text = eventText(session, event('The move did not finish within the simulation time limit.'))!;
    expect(text).toBe('The sequence did not complete');
    expect(text).not.toMatch(/teammate|pass|wins/);
  });
  it('a pass whose receiver never made contact keeps that fact', () => {
    expect(eventText(session, event('The ball reaches the target area, but the intended receiver does not make contact.'))).toBe('The ball reaches the target area, but the intended receiver does not make contact');
  });
  it('an unknown incomplete message stays neutral', () => {
    expect(eventText(session, event('something else'))).toBe('The sequence did not complete');
  });
});
