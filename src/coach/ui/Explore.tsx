import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRight, Clapperboard, GitCompareArrows, Pause, Play, RotateCcw, ShieldAlert, Sparkles } from 'lucide-react';
import type { AiSession, CounterEvidence, ExecutionBlocker, TacticalPlan } from '../../ai/contracts';
import { simulatePlan } from '../../ai/simulation';
import { executionFindings } from '../../ai/diagnostics';
import Pitch from '../../components/Pitch';
import { PitchStage } from './FootballVisuals';
import { frameAt } from '../../replay';
import type { CaseRevision, CoachAnalysis, EvidenceItem } from '../contracts';
import { EmptyView, TextList } from './shared';
import { failedEveryTest, OptionTestStatus, TacticalTestReport, TestCondition, TestingIdentity, TestSuiteSummary } from './TacticalTests';

const OUTCOMES: Record<string, string> = {
  shot: 'Shot created', retained: 'Possession retained', intercepted: 'Intercepted', out: 'Ball out of play', incomplete: 'Move incomplete',
};
const EVIDENCE_LABELS: Record<EvidenceItem['kind'], string> = {
  representative: 'Sampled test', worst: 'Worst observed', counterexample: 'Failing test', alternative: 'Same-input alternative',
};
const GUARDS: Record<string, string> = {
  opponent_near: 'Opponent near', opponent_far: 'Opponent clear', lane_open: 'Lane open', lane_blocked: 'Lane blocked',
};
const BLOCKERS: Record<ExecutionBlocker, string> = {
  none: 'Completed', dependency: 'Waiting for an earlier action to finish', 'no-ball': 'Player never had the ball in this window',
  'has-ball': 'Off-ball run requested while in possession', guard: 'Skipped: cue did not become true', 'branch-skipped': 'Skipped with the earlier branch',
  'actor-busy': 'Player occupied by another action',
  'time-window': 'Episode ended before the action window', 'target-not-reached': 'Run did not reach its target before the deadline',
  'possession-gained': 'Off-ball run ended on reception', 'possession-lost': 'Possession ended before completion', offside: 'Receiver offside when the pass was released',
  'episode-ended': 'Episode ended before completion', 'pass-incomplete': 'Delivery did not reach the intended receiver',
};

function describedPlayer(session: AiSession, id: number) {
  const player = session.scene.players.find(item => item.id === id);
  return player ? `${player.team === 'home' ? 'Home' : 'Away'} #${player.number} · ${player.role}` : `Player ${id}`;
}

function OptionActions({ session, plan }: { session: AiSession; plan: TacticalPlan }) {
  return <details className="coach-disclosure">
    <summary>View action sequence</summary>
    <ol className="coach-action-sequence">
      {plan.steps.map(step => <li key={step.id}>
        <strong>{describedPlayer(session, step.actorId)} · {step.kind}</strong>
        <span>{step.start.toFixed(1)}–{step.end.toFixed(1)} s
          {step.targetId !== null ? ` · ${describedPlayer(session, step.targetId)}` : ` · ${step.target.x}, ${step.target.y} m`}
          {step.condition !== 'always' && ` · ${GUARDS[step.condition]} (${step.radius} m)`}
        </span>
      </li>)}
    </ol>
  </details>;
}

/**
 * Execution check of the stored program, computed now. A proven timing error holds whatever the opponents do. Everything else was observed in a
 * changed test scene (opponents moved to the far goal line), so it is evidence to weigh, not a verdict on your situation.
 */
export function ExecutionNotes({ session, plan }: { session: AiSession; plan: TacticalPlan }) {
  const findings = useMemo(() => { try { return executionFindings(session, plan); } catch { return []; } }, [session, plan]);
  const heading = (finding: (typeof findings)[number]) => finding.kind === 'impossible' ? 'Cannot execute as written'
    : finding.code === 'window-too-short' ? 'Run cannot finish in time'
    : finding.code === 'blocked-in-test-scene' ? 'Blocked in the test scene' : 'Waits with the ball';
  return <div className="coach-execution-notes">
    <h3>Execution check</h3>
    {findings.length === 0
      ? <p className="coach-muted">No timing error is provable, and nothing was blocked or held in the test scene. This says nothing about how it fares against your defenders.</p>
      : <ul className="coach-list">{findings.map((finding, index) => <li key={index}><strong>{heading(finding)}.</strong> {finding.message}</li>)}</ul>}
    {findings.some(finding => finding.kind === 'risk') && <p className="coach-muted">These are risks to weigh, not failures: holding can be the comparison being made, and a step blocked in the test scene may complete in your situation.</p>}
  </div>;
}

function EvidenceReplay({ session, evidence, items, counters, time, onTime }: {
  session: AiSession; evidence: EvidenceItem; items: EvidenceItem[]; counters: CounterEvidence[];
  time: number; onTime: (value: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const tracks = useMemo(() => {
    const replay = (item: EvidenceItem) => {
      const plan = session.plans.find(candidate => candidate.id === item.planId);
      return plan ? { id: item.id, title: plan.title, kind: EVIDENCE_LABELS[item.kind], rollout: simulatePlan(session, plan, item.condition) } : null;
    };
    const result = [];
    const current = replay(evidence);
    if (current) result.push(current);
    if (evidence.kind === 'counterexample' || evidence.kind === 'alternative') {
      const failingPlanId = evidence.id.slice(0, evidence.id.lastIndexOf(':'));
      const pairId = `${failingPlanId}:${evidence.kind === 'counterexample' ? 'alternative' : 'counterexample'}`;
      const related = items.find(item => item.id === pairId);
      const paired = related && replay(related);
      if (paired) result.push(paired);
      const baseline = counters.find(item => item.planId === failingPlanId)?.baseline;
      if (baseline) result.push({
        id: 'baseline', title: session.plans.find(plan => plan.id === failingPlanId)?.title ?? 'Original plan',
        kind: 'Recorded search baseline', rollout: baseline,
      });
    }
    return result;
  }, [counters, evidence, items, session]);
  const last = Math.max(0, ...tracks.map(({ rollout }) => Math.round(rollout.duration * 10)));
  const tick = Math.min(time, last);

  useEffect(() => {
    if (!playing || tick >= last) return;
    const timer = window.setTimeout(() => {
      onTime(tick + 1);
      if (tick + 1 >= last) setPlaying(false);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [last, onTime, playing, tick]);

  function jump(value: number) {
    setPlaying(false);
    onTime(value);
  }

  return <>
    <details className="coach-disclosure coach-run-conditions"><summary>Replay conditions</summary><TestCondition session={session} condition={evidence.condition} /></details>
    <div className={`coach-replay-tracks${tracks.length > 1 ? ' has-comparison' : ''}`}>
      {tracks.map(({ id, title, kind, rollout }) => <figure className="coach-replay-track" key={id}>
        <figcaption><span>{kind}</span><strong>{title}</strong><span>{OUTCOMES[rollout.outcome] ?? rollout.outcome}</span></figcaption>
        <PitchStage><Pitch scenario={session.scene} frame={frameAt(rollout, tick / 10)} simulation={rollout} compact teamPaths /></PitchStage>
      </figure>)}
    </div>
    {last > 0 && <div className="coach-playback" role="group" aria-label="Evidence replay controls">
      <button className="coach-button coach-quiet coach-icon-button" type="button" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={() => {
        if (!playing && tick >= last) onTime(0);
        setPlaying(!playing);
      }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
      <button className="coach-button coach-quiet coach-icon-button" type="button" aria-label="Reset replay" onClick={() => jump(0)}><RotateCcw size={17} /></button>
      <input aria-label="Replay time" aria-valuetext={`${(tick / 10).toFixed(1)} seconds`} type="range" min={0} max={last} value={tick}
        onChange={event => jump(Number(event.target.value))} />
      <output>{(tick / 10).toFixed(1)} / {(last / 10).toFixed(1)} s</output>
    </div>}
    <details className="coach-disclosure">
      <summary>Simulation events</summary>
      <div className="coach-event-tracks">
        {tracks.map(({ id, kind, rollout }) => <div key={id}>
          <h3>{kind}</h3>
          {rollout.events.length ? <ol>{rollout.events.map((event, index) => <li key={index}>
            <button type="button" onClick={() => jump(Math.round(event.time * 10))}>
              <time>{event.time.toFixed(1)} s</time> {event.message}
            </button>
          </li>)}</ol> : <p className="coach-muted">No actions were recorded.</p>}
        </div>)}
      </div>
    </details>
    <details className="coach-disclosure">
      <summary>What actually executed</summary>
      <p className="coach-muted">These are measured events in this model run. A planned action is not evidence that the player performed it.</p>
      {tracks.filter(track => track.id !== 'baseline').map(track => <div className="coach-table-wrap" key={track.id}>
        <table className="coach-table">
          <caption>{track.title}</caption>
          <thead><tr><th scope="col">Action</th><th scope="col">Started</th><th scope="col">Result / blocker</th></tr></thead>
          <tbody>{track.rollout.execution.map(action => <tr key={action.stepId}>
            <th scope="row">{describedPlayer(session, action.actorId)} · {action.kind}</th>
            <td>{action.startedAt === null ? 'Never' : <button type="button" className="coach-button coach-quiet" onClick={() => jump(Math.round(action.startedAt! * 10))}>{action.startedAt.toFixed(1)} s</button>}</td>
            <td className={action.status === 'completed' || action.status === 'skipped' ? '' : 'coach-warning'}>{BLOCKERS[action.blocker]}{action.endedAt !== null ? ` at ${action.endedAt.toFixed(3)} s` : ''}</td>
          </tr>)}</tbody>
        </table>
      </div>)}
    </details>
  </>;
}

export function Explore({ revision, analysis, planId, onPlan, evidenceId, onEvidence, time, onTime, busy, onAnalyze, onRevise, onRepair, discussion }: {
  revision: CaseRevision; analysis?: CoachAnalysis; planId: string; onPlan: (id: string) => void;
  evidenceId: string; onEvidence: (id: string) => void; time: number; onTime: (value: number) => void;
  busy: boolean; onAnalyze: () => void; onRevise: (counter: CounterEvidence) => void; discussion: ReactNode;
  onRepair?: () => void;
}) {
  if (!analysis) return <div className="coach-stack">
    <TestingIdentity />
    <EmptyView title="Put the options under test" detail={revision.needsProgramRefresh
      ? 'Confirm the current facts and assumptions before generating and testing options.'
      : 'Run each option on shared inputs, check coach rules, then search for a simpler failing case you can replay.'}
      next={revision.needsProgramRefresh ? { view: 'scenario', label: 'Review the situation' } : undefined} />
    {!revision.needsProgramRefresh && <button className="coach-button coach-primary coach-fit" type="button" disabled={busy} onClick={onAnalyze}>Run test suite <ArrowRight size={17} /></button>}
    {discussion}
  </div>;

  const { batch, counters, violations, evidence } = analysis;
  const session = revision.session;
  const requested = evidence.find(item => item.id === evidenceId);
  // A version that stores a retest opens on its revised option, so the original-input result is visible without a click.
  const selected = session.plans.find(plan => plan.id === (requested?.planId ?? planId)) ?? session.plans.find(plan => plan.id === revision.retest?.revisedPlanId) ?? session.plans[0];
  const invalid = new Set(violations.map(violation => violation.planId));
  const validCount = session.plans.filter(plan => !invalid.has(plan.id)).length;
  const result = batch.results.find(item => item.plan.id === selected?.id);
  const choices = evidence.filter(item => item.planId === selected?.id);
  const activeEvidence = evidenceId ? requested : choices[0];
  const counter = counters.find(item => item.planId === selected?.id);

  return <div className="coach-stack">
    <TestSuiteSummary analysis={analysis} busy={busy} run={onAnalyze} />
    <section className="coach-card coach-comparison">
      <div className="coach-card-heading coach-between">
        <div className="coach-inline"><GitCompareArrows size={20} /><h2>Tactics under test</h2></div>
        <span className="coach-muted">Select an option to inspect its tests</span>
      </div>
      {validCount <= 1 && <p className="coach-warning">{validCount === 1
        ? 'One candidate meets the constraints. There is no valid alternative for comparison.'
        : 'No candidate meets the constraints. Review the situation and generate new options.'}</p>}
      {batch.results.length > 0 && batch.results.every(r => failedEveryTest(r)) && <div className="coach-notice is-error" role="status" data-testid="all-options-failed">
        <ShieldAlert size={19} /><span>None of the {batch.results.length} options produced a shot or kept possession in any of the {batch.conditions.length} shared tests. This is insufficient evidence for a recommendation, not a pass. Check the starting positions and opponent assumptions, then describe a correction below or <a href="#scenario">review the situation</a>.</span>
      </div>}
      {batch.results.some(r => r.stalled > 0) && <div className="coach-notice">
        <ShieldAlert size={19} /><span>Some runs retained possession without completing their intended ball actions. Review execution before choosing an option.</span>
        {onRepair && <button className="coach-button coach-quiet" type="button" disabled={busy} onClick={onRepair}><Sparkles size={16} /> Repair stalled actions</button>}
      </div>}
      <div className="coach-option-grid">
        {session.plans.map((plan, index) => {
          const tested = batch.results.find(item => item.plan.id === plan.id);
          return <button type="button" key={plan.id} className="coach-option" aria-pressed={selected?.id === plan.id}
            onClick={() => onPlan(plan.id)}>
            <span className="football-option-heading"><span className="football-option-index">{String(index + 1).padStart(2, '0')}</span><span className="football-option-label">{selected?.id === plan.id ? 'Selected option' : 'Candidate option'}<ArrowRight size={16} /></span></span>
            <strong>{plan.title}</strong>
            <OptionTestStatus counter={counters.find(item => item.planId === plan.id)} ruleBroken={invalid.has(plan.id)} failedAll={failedEveryTest(tested) && !counters.find(item => item.planId === plan.id)?.found} />
            {tested && <span className="coach-option-counts">
              <span><b>{tested.shots}<small>/{tested.samples}</small></b>Shots</span>
              <span><b>{tested.turnovers}<small>/{tested.samples}</small></b>Turnovers</span>
              <span><b>{tested.retained}<small>/{tested.samples}</small></b>Retained</span>
              {tested.stalled > 0 && <span className="coach-warning">{tested.stalled}/{tested.samples} stalled</span>}
            </span>}
            {tested && <span className="football-outcome-bar" aria-hidden="true"><i style={{ width: `${tested.samples ? tested.shots / tested.samples * 100 : 0}%` }} /><i style={{ width: `${tested.samples ? tested.turnovers / tested.samples * 100 : 0}%` }} /><i style={{ width: `${tested.samples ? tested.retained / tested.samples * 100 : 0}%` }} /></span>}
          </button>;
        })}
      </div>
      {selected && <details className="coach-disclosure"><summary>Option details & defensive breakdown</summary><div className="coach-option-detail">
        <div>
          <h3>{selected.title}</h3><p>{selected.summary}</p>
          <OptionActions session={session} plan={selected} />
          <ExecutionNotes session={session} plan={selected} />
          {result && <p className="coach-muted">Across the sample, {result.actionCompletions} of {result.actionOpportunities} applicable ball actions completed and {result.actionBlocks} were blocked or unfinished. The count covers actions in time windows the run reached and excludes skipped branches.</p>}
          {invalid.has(selected.id) && <div className="coach-violations"><ShieldAlert size={17} />
            <div><strong>Constraint checks failed</strong><TextList items={violations.filter(item => item.planId === selected.id)
              .map(item => `${item.constraint}${item.time === null ? '' : ` · ${item.time.toFixed(1)} s`}`)} /></div>
          </div>}
        </div>
        {result && <div className="coach-table-wrap">
          <table className="coach-table">
            <caption>Comparison by defensive program</caption>
            <thead><tr><th scope="col">Defensive program</th><th scope="col">Tested</th><th scope="col">Shots</th><th scope="col">Turnovers</th></tr></thead>
            <tbody>{result.byOpponent.map(item => <tr key={item.id}><th scope="row">{item.title}</th><td>{item.samples}</td><td>{item.shots}</td><td>{item.turnovers}</td></tr>)}</tbody>
          </table>
        </div>}
      </div></details>}
    </section>

    <div className="coach-bench">
    <section className="coach-card coach-replay" id="stress-test">
      <div className="coach-card-heading coach-between">
        <div className="coach-inline"><Clapperboard size={19} /><h2>Test replay</h2></div>
        {activeEvidence && <label className="coach-inline">Replay
          <select aria-label="Replay evidence" value={activeEvidence.id} onChange={event => onEvidence(event.target.value)}>
            {choices.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
          </select>
        </label>}
      </div>
      {evidenceId && !activeEvidence && <p className="coach-warning">This evidence link is unavailable for the current analysis.</p>}
      {activeEvidence
        ? <EvidenceReplay key={activeEvidence.id} session={session} evidence={activeEvidence} items={evidence} counters={counters} time={time} onTime={onTime} />
        : <p className="coach-muted">No replay evidence is available for this option.</p>}
    </section>
      {selected && <TacticalTestReport revision={revision} analysis={analysis} plan={selected} counter={counter} busy={busy} replay={onEvidence} revise={onRevise} />}
    </div>

    {discussion}
  </div>;
}
