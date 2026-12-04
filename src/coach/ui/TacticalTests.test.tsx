import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fixture, plan, step } from '../../ai/fixtures';
import { MIN_UTILITY_DIFFERENCE, SEARCH_CHECKS } from '../../ai/experiment';
import { activeRevision, createCase } from '../case';
import type { CoachConstraint } from '../contracts';
import { buildCoachAnalysis, evidenceManifest } from '../evidence';
import { failedEveryTest, OptionTestStatus, RetestResult, TacticalTestReport, TestSuiteSummary } from './TacticalTests';
import { ExecutionNotes, Explore } from './Explore';

function example(constraints: CoachConstraint[] = [], holdOnly = false) {
  const session = fixture();
  session.scene.players.find(player => player.id === 13)!.y = 20.95;
  if (holdOnly) {
    session.plans = [plan('hold-a', step('a', 2, 'hold')), plan('hold-b', step('b', 2, 'hold'))];
    session.opponents = [plan('watch', step('watch', 13, 'hold')), plan('wait', step('wait', 13, 'hold'))];
  }
  const revision = activeRevision(createCase(session, 'Look up before choosing.', 'match-preparation', { constraints }));
  const analysis = buildCoachAnalysis(session, constraints, revision.id);
  return { session, revision, analysis };
}

describe('tactical software-testing presentation', () => {
  it('reports the real batch and counterexample counts without calling batch runs all search executions', () => {
    const { analysis } = example();
    const html = renderToStaticMarkup(<TestSuiteSummary analysis={analysis} busy={false} run={() => {}} />);
    expect(html).toContain('Football × software testing');
    expect(html).toContain(`<strong>${analysis.batch.runs}</strong><span>Batch runs`);
    expect(html).toContain(`<strong>${analysis.batch.conditions.length}</strong><span>Shared test inputs`);
    expect(html).toContain(`<strong>${analysis.counters.filter(counter => counter.found).length}<small>/${analysis.batch.results.length}</small>`);
    expect(evidenceManifest(analysis).search).toEqual({ maxChecksPerPlan: SEARCH_CHECKS, minUtilityDifference: MIN_UTILITY_DIFFERENCE });
  });

  it('shows a genuine searched failure, its accepted shrinks and reproducible input', () => {
    const { analysis, revision, session } = example();
    const counter = analysis.counters.find(item => item.found)!;
    expect(counter).toBeDefined();
    const candidate = session.plans.find(item => item.id === counter.planId)!;
    const html = renderToStaticMarkup(<TacticalTestReport revision={revision} analysis={analysis} plan={candidate} counter={counter} busy={false} replay={() => {}} revise={() => {}} />);
    expect(html).toContain('Property-based testing / fast-check');
    expect(html).toContain('Failed a tested property');
    expect(html).toContain(`<b>${counter.numRuns}</b>`);
    expect(html).toContain(`<b>${counter.numShrinks}</b>`);
    expect(html).toContain('accepted shrink');
    expect(html).toContain('Replay failing test');
    expect(html).toContain('Revise &amp; retest');
    expect(html).toContain(`<dd>${counter.condition!.reaction.toFixed(2)} s</dd>`);
    expect(html).toContain(`<dd>${counter.condition!.seed}</dd>`);
    expect(html).toContain(`<code>${counter.path}</code>`);
    expect(html).toContain(`at least ${MIN_UTILITY_DIFFERENCE}`);
    expect(html).toContain('without proving a global minimum');
    expect(html).not.toContain('All tests passed');
  });

  it('does not present an exhausted search or zero ball actions as proof of safety', () => {
    const { analysis, revision, session } = example([], true);
    const counter = analysis.counters[0];
    expect(counter.found).toBe(false);
    const html = renderToStaticMarkup(<TacticalTestReport revision={revision} analysis={analysis} plan={session.plans[0]} counter={counter} busy={false} replay={() => {}} revise={() => {}} />);
    expect(html).toContain('No counterexample found.');
    expect(html).toContain('Not falsified in this search');
    expect(html).toContain('This does not prove the tactic is safe.');
    expect(html).toContain('No applicable ball actions');
    expect(html).toContain('None specified');
    expect(html).not.toContain('Replay failing test');
    expect(html).not.toContain('test-met');
    expect(html).not.toContain('Replayed');
  });

  it('distinguishes missing search evidence from a completed search', () => {
    const { analysis, revision, session } = example();
    const html = renderToStaticMarkup(<TacticalTestReport revision={revision} analysis={analysis} plan={session.plans[0]} busy={false} replay={() => {}} revise={() => {}} />);
    expect(html).toContain('Search not run yet.');
    expect(html).toContain('Not tested');
    expect(html).not.toContain('No counterexample found.');
    expect(html).not.toContain('Replayed');
  });

  it('keeps automatic rule breaches separate from qualitative coach notes', () => {
    const constraints: CoachConstraint[] = [
      { kind: 'avoid-action', playerId: 2, action: 'pass', x: null, y: null, text: 'Home #2 must not pass.' },
      { kind: 'note', playerId: null, action: null, x: null, y: null, text: 'Look up before receiving.' },
    ];
    const { analysis, revision, session } = example(constraints);
    const html = renderToStaticMarkup(<TacticalTestReport revision={revision} analysis={analysis} plan={session.plans[0]} counter={analysis.counters[0]} busy={false} replay={() => {}} revise={() => {}} />);
    expect(html).toContain('1 breached');
    expect(html).toContain('Home #2 must not pass.');
    expect(html).toContain('qualitative coach note');
    expect(html).toContain('coach review');
    expect(html).not.toContain('2 met in checked runs');
    expect(renderToStaticMarkup(<OptionTestStatus counter={analysis.counters[0]} ruleBroken />)).toContain('Rule breached');
  });

  it('states the original-input retest honestly, including a pass that is not proof of safety', () => {
    const { analysis, session } = example();
    const counter = analysis.counters.find(item => item.found)!;
    const base = { sourceRevisionId: 'r0', originalPlanId: counter.planId, revisedPlanId: 'rev', engineVersion: 'v', condition: counter.condition!,
      originalUtility: 0, revisedUtility: 0.15, referenceUtility: 0.22, referenceKind: 'baseline' as const, threshold: MIN_UTILITY_DIFFERENCE, violations: [] };
    const passed = renderToStaticMarkup(<RetestResult session={session} retest={{ ...base, outcome: 'passes-original-check' }} />);
    expect(passed).toContain('Passes the original failing input');
    expect(passed).toContain('not proof that the revision is safe');
    expect(passed).toContain('<dt>Revised</dt><dd>0.15</dd>');
    expect(passed).not.toContain('Wider trade-off');
    const withBatch = renderToStaticMarkup(<RetestResult session={session} retest={{ ...base, outcome: 'passes-original-check' }} batch={{ original: { shots: 1, turnovers: 5, retained: 0, samples: 6 }, revised: { shots: 0, turnovers: 2, retained: 4, samples: 6 } }} />);
    expect(withBatch).toContain('Wider trade-off across the shared inputs');
    expect(withBatch).toContain('1 shots · 5 turnovers · 0 retained of 6');
    expect(withBatch).toContain('separate result');
    const failed = renderToStaticMarkup(<RetestResult session={session} retest={{ ...base, revisedUtility: 0, outcome: 'still-fails' }} />);
    expect(failed).toContain('Still fails the original input');
    expect(failed).toContain('A higher average does not fix this input');
    const invalid = renderToStaticMarkup(<RetestResult session={session} retest={{ ...base, outcome: 'invalid', violations: ['Home #2 must not pass.'] }} />);
    expect(invalid).toContain('Home #2 must not pass.');
  });

  it('does not present a missing counterexample as reassurance when every option failed every shared test', () => {
    const session = fixture();
    session.scene.players.find(player => player.id === 13)!.y = 20;       // the defender stands in every pass lane
    session.plans = [plan('blocked-a', step('a', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3 })), plan('blocked-b', step('b', 2, 'pass', { target: { x: 39, y: 20 }, targetId: 4 }))];
    const revision = activeRevision(createCase(session, 'Everything is blocked.', 'match-preparation'));
    const analysis = buildCoachAnalysis(session, [], revision.id);
    expect(analysis.batch.results.every(result => result.shots + result.retained === 0)).toBe(true);
    expect(analysis.counters.every(counter => !counter.found)).toBe(true);      // nothing successful to compare against
    expect(analysis.batch.results.every(result => failedEveryTest(result))).toBe(true);
    const report = renderToStaticMarkup(<TacticalTestReport revision={revision} analysis={analysis} plan={session.plans[0]} counter={analysis.counters[0]} busy={false} replay={() => {}} revise={() => {}} />);
    expect(report).toContain('Every shared test failed.');
    expect(report).toContain('Failed every shared test');
    expect(report).toContain('not a pass');
    expect(report).not.toContain('No counterexample found');
    expect(report).not.toContain('Not falsified in this search');
    const bench = renderToStaticMarkup(<Explore revision={revision} analysis={analysis} planId="" onPlan={() => {}} evidenceId="" onEvidence={() => {}} time={0} onTime={() => {}}
      busy={false} onAnalyze={() => {}} onRevise={() => {}} discussion={null} />);
    expect(bench).toContain('insufficient evidence for a recommendation');
    expect(bench).not.toContain('No counterexample found');
    // A mixed result must not trigger the notice.
    const mixed = example();
    expect(renderToStaticMarkup(<Explore revision={mixed.revision} analysis={mixed.analysis} planId="" onPlan={() => {}} evidenceId="" onEvidence={() => {}} time={0} onTime={() => {}}
      busy={false} onAnalyze={() => {}} onRevise={() => {}} discussion={null} />)).not.toContain('insufficient evidence for a recommendation');
  });

  it('shows execution notes: a proven error, an observation from the test scene and a measured wait are worded differently', () => {
    const session = fixture();
    const broken = plan('broken', step('run', 2, 'carry', { target: { x: 80, y: 20 }, start: 0, end: 1 }), step('then', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'run', start: 0, end: 9 }));
    const holding = plan('holding', step('shield', 2, 'carry', { target: { x: 22, y: 20 }, start: 0, end: 3 }), step('wait', 2, 'hold', { after: 'shield', start: 0, end: 4 }), step('release', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'wait', start: 0, end: 8 }));
    const lost = plan('lost', step('lost-ball', 2, 'pass', { target: { x: 80, y: 50 }, targetId: 4, start: 0, end: 4 }));
    const error = renderToStaticMarkup(<ExecutionNotes session={session} plan={broken} />);
    expect(error).toContain('Cannot execute as written');
    expect(error).toContain('Step &quot;run&quot;');
    expect(error).toContain('whatever the opponents do');
    const observed = renderToStaticMarkup(<ExecutionNotes session={session} plan={lost} />);
    expect(observed).toContain('Blocked in the test scene');
    expect(observed).not.toContain('Cannot execute');
    expect(observed).toContain('every opponent is moved to the far goal line');
    const wait = renderToStaticMarkup(<ExecutionNotes session={session} plan={holding} />);
    expect(wait).toContain('Waits with the ball');
    expect(wait).not.toContain('Cannot execute');
    expect(wait).toContain('not failures');
    const clean = renderToStaticMarkup(<ExecutionNotes session={session} plan={session.plans[0]} />);
    expect(clean).toContain('says nothing about how it fares against your defenders');
    for (const html of [error, observed, wait, clean]) expect(html).not.toMatch(/no defenders|nobody defends/i);
  });
});
