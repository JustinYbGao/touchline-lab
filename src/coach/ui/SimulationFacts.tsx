import { useMemo } from 'react';
import { AlertTriangle, BarChart3, Link2 } from 'lucide-react';
import type { CaseRevision, CoachAnalysis } from '../contracts';
import { simulationFacts, type PlanFacts, type SimulationFacts, type TraceFacts } from '../brief-facts';
import type { OpenEvidence } from './shared';

function Trace({ trace, open }: { trace: TraceFacts; open: OpenEvidence }) {
  return <li className="coach-sim-trace">
    <div className="coach-sim-trace-head">
      <strong>{trace.label}</strong>
      <span>{trace.sameRunAs ? `The same run as the ${trace.sameRunAs.split(':')[1]} run.` : trace.summary}</span>
      <a href="#compare" onClick={event => { event.preventDefault(); open(trace.id); }}><Link2 size={14} /> Replay</a>
    </div>
    {!trace.sameRunAs && <details className="coach-sim-steps">
      <summary>What each step did{trace.opponent ? ` against ${trace.opponent.title}` : ''}</summary>
      <ul className="coach-list">{trace.steps.map(step => <li key={step.stepId} className={step.completed ? 'is-done' : 'is-not-done'}>{step.text}</li>)}</ul>
      {trace.opponent && <p className="coach-muted">Input: reaction {trace.opponent.reaction.toFixed(2)} s, pace x{trace.opponent.pace.toFixed(2)}, pass error {trace.opponent.passError.toFixed(2)} m. This is one run, not a typical one.</p>}
    </details>}
  </li>;
}

function Plan({ plan, traces, open }: { plan: PlanFacts; traces: TraceFacts[]; open: OpenEvidence }) {
  return <li className="coach-sim-plan" data-plan-id={plan.planId}>
    <h3>{plan.title}</h3>
    <p className="coach-sim-numbers">{plan.summary}</p>
    {plan.stall.sentence && <p className={`coach-sim-stall is-${plan.stall.status}`} role="note"><AlertTriangle size={15} aria-hidden="true" /> {plan.stall.sentence}</p>}
    {plan.excluded && <p className="coach-warning">Excluded by a coach constraint.</p>}
    <details className="coach-disclosure">
      <summary>Opponents and replayable runs</summary>
      {plan.byOpponent && <ul className="coach-list">{plan.byOpponent.map(item => <li key={item.id}><strong>{item.title}</strong>: {item.sentence}</li>)}</ul>}
      {plan.counterexample !== null && <p className="coach-muted">{plan.counterexample ? 'The search found a counterexample (a failing input), shrunk and replayed by code.' : 'The bounded search found no counterexample. That is not proof of safety.'}</p>}
      <ul className="coach-sim-traces">{traces.map(trace => <Trace key={trace.id} trace={trace} open={open} />)}</ul>
    </details>
  </li>;
}

export function SimulationFactsView({ facts, open }: { facts: SimulationFacts; open: OpenEvidence }) {
  if (facts.status === 'none') return null;
  return <section className="coach-card coach-sim-facts" aria-label="Simulation facts">
    <div className="coach-card-heading coach-between">
      <div className="coach-inline"><BarChart3 size={18} /><h2>What the tests show</h2></div>
      <span className="coach-chip">Counted by the simulator</span>
    </div>
    {facts.status === 'stale' ? <p className="coach-warning" role="status">{facts.notice}</p> : <>
      <p className="coach-muted">{facts.poolSize ? `${facts.poolSize} shared inputs per option, the same for every option. ` : ''}These numbers and events are computed, not written by AI.</p>
      <ol className="coach-sim-plans">{facts.plans.map(plan => <Plan key={plan.planId} plan={plan} open={open} traces={facts.traces.filter(trace => trace.planId === plan.planId)} />)}</ol>
      <details className="coach-disclosure">
        <summary>How these are counted</summary>
        <p><strong>Retained</strong>: the home team still had the ball when the run ended (at most 10 seconds; a run can end earlier), with no shot, interception, tackle or miss. Losing the ball means it was intercepted, tackled, went out or was not received; it does not always mean an opponent took it. A shot ends the run and is counted separately. <strong>Stalled</strong>: a retained run in which an authored ball action stayed blocked, or the player made no decision action and had no deliberate hold. A stalled run is not a success. Results come from a short ground-ball model, not from match data.</p>
      </details>
    </>}
  </section>;
}

/** The card for the brief page: reads the case version and the live analysis, and shows nothing it cannot stand behind. */
export function SimulationFactsCard({ revision, analysis, open }: { revision: CaseRevision; analysis?: CoachAnalysis; open: OpenEvidence }) {
  const facts = useMemo(() => simulationFacts(revision, analysis), [revision, analysis]);
  return <SimulationFactsView facts={facts} open={open} />;
}
