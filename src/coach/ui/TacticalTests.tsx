import { ArrowRight, Bug, Check, FlaskConical, Play, RotateCcw, Search, ShieldAlert, Shrink, Sparkles } from 'lucide-react';
import { MAX_PLANS } from '../../ai/client';
import type { AiSession, CounterEvidence, PlanResult, SampleCondition, TacticalPlan } from '../../ai/contracts';
import { MIN_UTILITY_DIFFERENCE, SEARCH_CHECKS } from '../../ai/experiment';
import type { CaseRevision, CoachAnalysis, RevisionRetest } from '../contracts';
import { ModelReceipt, TextList } from './shared';
import './tactical-tests.css';

const OUTCOMES: Record<string, string> = { shot: 'Shot created', retained: 'Possession retained', intercepted: 'Intercepted', out: 'Ball out', incomplete: 'Move incomplete' };

export function TestingIdentity() {
  return <div className="testing-identity"><FlaskConical size={18} /><div><strong>Football × software testing</strong><span>AI proposes moves. Tests try to break them.</span></div></div>;
}

export function TestCondition({ session, condition }: { session: AiSession; condition: SampleCondition }) {
  return <dl className="coach-conditions">
    <div><dt>Defensive program</dt><dd>{session.opponents.find(item => item.id === condition.opponentId)?.title ?? condition.opponentId}</dd></div>
    <div><dt>Reaction delay</dt><dd>{condition.reaction.toFixed(2)} s</dd></div>
    <div><dt>Defensive speed</dt><dd>{condition.pace.toFixed(2)}×</dd></div>
    <div><dt>Lateral pass error</dt><dd>{condition.passError.toFixed(2)} m</dd></div>
    <div><dt>Condition seed</dt><dd>{condition.seed}</dd></div>
  </dl>;
}

/** True when no shared test produced a shot or retained possession. A relative counterexample search has nothing to compare against then. */
export const failedEveryTest = (result?: Pick<PlanResult, 'samples' | 'shots' | 'retained'>) => !!result && result.samples > 0 && result.shots + result.retained === 0;

export function OptionTestStatus({ counter, ruleBroken = false, failedAll = false }: { counter?: CounterEvidence; ruleBroken?: boolean; failedAll?: boolean }) {
  const failing = ruleBroken || !!counter?.found || failedAll;
  return <span className={`tactical-test-status ${failing ? 'is-failing' : 'is-unresolved'}`}>
    {ruleBroken ? <ShieldAlert size={13} /> : counter?.found || failedAll ? <Bug size={13} /> : <Search size={13} />}
    {ruleBroken ? 'Rule breached' : counter?.found ? 'Counterexample found' : failedAll ? 'Failed every shared test' : counter ? 'No counterexample found' : 'Not tested'}
  </span>;
}

export function TestSuiteSummary({ analysis, busy, run }: { analysis: CoachAnalysis; busy: boolean; run: () => void }) {
  const failures = analysis.counters.filter(counter => counter.found).length;
  return <section className="coach-card tactical-test-suite" aria-label="Software testing summary">
    <div className="tactical-test-suite-heading"><TestingIdentity /><button type="button" className="coach-button coach-quiet" disabled={busy} onClick={run}><RotateCcw size={15} />Run test suite</button></div>
    <div className="tactical-suite-metrics">
      <div><strong>{analysis.batch.runs}</strong><span>Batch runs</span></div>
      <div><strong>{analysis.batch.conditions.length}</strong><span>Shared test inputs</span></div>
      <div className={failures ? 'has-failures' : ''}><strong>{failures}<small>/{analysis.batch.results.length}</small></strong><span>Options with counterexamples</span></div>
    </div>
    <div className="tactical-test-pipeline" aria-label="Testing method"><span><Sparkles size={13} />Generate options</span><ArrowRight size={12} /><span><FlaskConical size={13} />Stress-test</span><ArrowRight size={12} /><span><Shrink size={13} />Simplify failure</span><ArrowRight size={12} /><span><Play size={13} />Replay</span></div>
  </section>;
}

const RETEST_HEADLINE: Record<RevisionRetest['outcome'], string> = {
  'still-fails': 'Still fails the original input',
  'passes-original-check': 'Passes the original failing input',
  invalid: 'Original-input check invalid',
};

type BatchLine = { shots: number; turnovers: number; retained: number; samples: number };

export function RetestResult({ retest, session, batch }: { retest: RevisionRetest; session: AiSession; batch?: { original?: BatchLine; revised?: BatchLine } }) {
  const original = session.plans.find(item => item.id === retest.originalPlanId)?.title ?? retest.originalPlanId;
  const line = (value?: BatchLine) => value ? `${value.shots} shots · ${value.turnovers} turnovers · ${value.retained} retained of ${value.samples}` : 'not available';
  return <div className={`tactical-retest is-${retest.outcome}`} role="status" aria-label="Original failing input retest">
    <strong>{retest.outcome === 'passes-original-check' ? <Check size={15} /> : <Bug size={15} />} {RETEST_HEADLINE[retest.outcome]}</strong>
    <p className="coach-muted">Same input as the verified failure of <em>{original}</em>. It fails if the revision is at least {retest.threshold.toFixed(2)} below the frozen {retest.referenceKind} (model utility, not a match probability).</p>
    <dl className="tactical-retest-figures">
      <div><dt>Original</dt><dd>{retest.originalUtility.toFixed(2)}</dd></div>
      <div><dt>Revised</dt><dd>{retest.revisedUtility.toFixed(2)}</dd></div>
      <div><dt>Frozen {retest.referenceKind}</dt><dd>{retest.referenceUtility.toFixed(2)}</dd></div>
    </dl>
    {retest.outcome === 'invalid' && <TextList items={retest.violations} />}
    <p className="coach-muted">{retest.outcome === 'passes-original-check' ? 'This is one input, not proof that the revision is safe.' : retest.outcome === 'invalid' ? 'A broken coach rule is never counted as a pass.' : 'A higher average does not fix this input.'}</p>
    {batch && <details className="coach-disclosure tactical-retest-batch"><summary>Wider trade-off across the shared inputs</summary>
      <p>Original: {line(batch.original)}</p><p>Revised: {line(batch.revised)}</p>
      <p className="coach-muted">This is a separate result from the original-input check above.</p></details>}
  </div>;
}

export function TacticalTestReport({ revision, analysis, plan, counter, busy, replay, revise }: {
  revision: CaseRevision; analysis: CoachAnalysis; plan: TacticalPlan; counter?: CounterEvidence; busy: boolean;
  replay: (id: string) => void; revise: (counter: CounterEvidence) => void;
}) {
  const rules = revision.constraints.filter(rule => rule.kind !== 'note');
  const manual = revision.constraints.filter(rule => rule.kind === 'note');
  const violations = analysis.violations.filter(item => item.planId === plan.id);
  const retest = revision.retest?.revisedPlanId === plan.id ? revision.retest : undefined;
  const result = analysis.batch.results.find(item => item.plan.id === plan.id);
  const found = !!(counter?.found && counter.failure && counter.condition);
  const failedAll = !found && failedEveryTest(result);
  const alternative = revision.session.plans.find(item => item.id === counter?.alternativePlanId);
  const baselineGap = found && counter?.baseline ? counter.baseline.utility - counter.failure!.utility : null;
  const alternativeGap = found && counter?.alternative ? counter.alternative.utility - counter.failure!.utility : null;

  return <section className={`coach-card tactical-test-report${found ? ' has-counterexample' : ''}`} aria-label="Selected tactic test report">
    <div className="tactical-report-heading"><div><p className="coach-kicker">Property-based testing / fast-check</p><h2>{found ? 'A counterexample you can replay.' : failedAll ? 'Every shared test failed.' : counter ? 'No counterexample found.' : 'Search not run yet.'}</h2></div><OptionTestStatus counter={counter} failedAll={failedAll} /></div>
    <p className="tactical-report-option">Testing: <strong>{plan.title}</strong></p>
    <div className="tactical-checks">
      <div><span>Coach rules</span><strong className={violations.length ? 'test-fail' : rules.length ? 'test-met' : ''}>{!rules.length ? 'None specified' : violations.length ? `${violations.length} breached` : `${rules.length} met in checked runs`}</strong></div>
      <div><span>Action execution</span><strong className={result?.actionBlocks ? 'test-fail' : result?.actionOpportunities ? 'test-met' : ''}>{!result ? 'Not tested' : !result.actionOpportunities ? 'No applicable ball actions' : result.actionBlocks ? `${result.actionBlocks}/${result.actionOpportunities} blocked or unfinished` : `${result.actionCompletions}/${result.actionOpportunities} completed`}</strong></div>
      <div><span>Counterexample search</span><strong className={found || failedAll ? 'test-fail' : ''}>{found ? 'Failed a tested property' : failedAll ? 'Nothing to compare: every test failed' : counter ? 'Not falsified in this search' : 'Not run'}</strong></div>
    </div>
    {violations.length > 0 && <div className="tactical-rule-failures"><ShieldAlert size={16} /><TextList items={violations.map(item => `${item.constraint}${item.time === null ? '' : ` · ${item.time.toFixed(1)} s`}`)} /></div>}
    {retest && <RetestResult retest={retest} session={revision.session} batch={{ original: analysis.batch.results.find(item => item.plan.id === retest.originalPlanId), revised: analysis.batch.results.find(item => item.plan.id === retest.revisedPlanId) }} />}
    {manual.length > 0 && <p className="tactical-manual-notes">{manual.length} qualitative coach note{manual.length === 1 ? '' : 's'} still require{manual.length === 1 ? 's' : ''} coach review.</p>}
    {found && counter ? <div className="tactical-failure-detail">
      <div className="tactical-failure-explanation"><div className="tactical-failure-outcome"><Bug size={21} /><div><span>Observed result</span><strong>{OUTCOMES[counter.failure!.outcome] ?? counter.failure!.outcome}</strong></div></div>
        {alternative && counter.alternative && alternativeGap !== null && alternativeGap >= MIN_UTILITY_DIFFERENCE && <p><strong>{alternative.title}</strong> achieved <em>{(OUTCOMES[counter.alternative.outcome] ?? counter.alternative.outcome).toLowerCase()}</em> under the same conditions.</p>}
        {baselineGap !== null && baselineGap >= MIN_UTILITY_DIFFERENCE && <p>This option fell below its successful baseline under changed conditions.</p>}
        <div className="tactical-shrink-trace"><span><Search size={14} /><b>{counter.numRuns}</b> generated input{counter.numRuns === 1 ? '' : 's'}</span><ArrowRight size={12} /><span><Shrink size={14} /><b>{counter.numShrinks}</b> accepted shrink{counter.numShrinks === 1 ? '' : 's'}</span><ArrowRight size={12} /><span><Check size={14} />Replayed</span></div>
        <div className="coach-actions"><button className="coach-button coach-primary" type="button" onClick={() => replay(`${plan.id}:counterexample`)}><Play size={16} />Replay failing test</button>
          {revision.session.plans.length < MAX_PLANS ? <button className="coach-button coach-quiet" type="button" disabled={busy} onClick={() => revise(counter)}><Sparkles size={16} />Revise & retest</button> : <span className="coach-muted">Maximum of {MAX_PLANS} options reached.</span>}
        </div>
      </div>
      <div className="tactical-failing-input"><h3>The failing input</h3><TestCondition session={revision.session} condition={counter.condition!} /></div>
    </div> : <div className="tactical-search-empty"><Search size={20} /><p>{failedAll ? 'This option produced no shot and kept no possession in any shared test. The search compares an option with a successful run, and none exists, so the missing counterexample is not a pass. Treat the evidence as insufficient: correct the situation or the opponent assumptions below.' : counter ? `The search did not find a qualifying failure within ${SEARCH_CHECKS} evaluations. This does not prove the tactic is safe.` : 'Run the test suite to search for a condition that defeats this option.'}</p></div>}
    <details className="coach-disclosure tactical-test-contract"><summary>Test contract & reproduction details</summary>
      <dl className="tactical-contract-steps"><div><dt>GIVEN</dt><dd>This starting board and the selected AI action sequence.</dd></div><div><dt>VARY</dt><dd>Defensive program, reaction delay, speed and lateral pass error. The starting positions stay fixed.</dd></div><div><dt>FAIL IF</dt><dd>The option loses at least {MIN_UTILITY_DIFFERENCE} model utility against a successful baseline, or a successful alternative scores at least {MIN_UTILITY_DIFFERENCE} higher under identical conditions.</dd></div></dl>
      <p className="coach-muted">Successful here means a shot or retained possession without a turnover. Utility is a model score, not a match probability. The {SEARCH_CHECKS}-evaluation search budget includes attempted shrinks; accepted shrinks simplify a failing input without proving a global minimum.</p>
      {counter && <><p className="tactical-reproduction-id">Search seed <code>{counter.seed}</code>{counter.path !== null && <> · Shrink path <code>{counter.path}</code></>}</p>{found && <p>{counter.message}</p>}<TextList items={counter.changes} /></>}
      {manual.length > 0 && <><h3>Coach-reviewed notes</h3><TextList items={manual.map(note => note.text)} /></>}
    </details>
    {revision.meta && <ModelReceipt meta={revision.meta} />}
  </section>;
}
