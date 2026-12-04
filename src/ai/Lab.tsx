import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Activity, ArrowRight, Check, Download, Flag, FlaskConical, GitCompareArrows, Goal, Layers, LoaderCircle, Pause, Play, RotateCcw, ScanLine, ShieldAlert, Sparkles } from 'lucide-react';
import Pitch from '../components/Pitch';
import type { Scenario } from '../domain';
import { ENGINE_VERSION } from './contracts';
import type { AiSession, BatchResult, CounterEvidence, ModelMeta, PlanResult, Rollout, SampleCondition, Step, TacticalPlan } from './contracts';
import { changedStepIds, checkModel, createRevisionSession, generateSession, loadSavedExample, MAX_PLANS, revisePlan, sharedConditionPool } from './client';
import type { Generated, ModelStatus, Revised } from './client';
import { simulatePlan } from './simulation';
import './lab.css';

const EXAMPLE_PROMPT = 'We play a 4-3-3. Our left-footed right winger, number 7, receives just outside the right corner of the penalty area and often cuts inside immediately. The opposing left back blocks the inside route, and their holding midfielder is moving over to double-team him. Number 9 attacks the near post, number 11 waits at the far post, and our right back, number 2, can overlap. I want to train number 7 to scan for support first: compare an early cross, using the overlap, and combining with a midfielder, while keeping a sensible cut-inside option.';
const OPTIONS = { seed: 20261116, samplesPerOpponent: 24 };
const OUTCOME: Record<Rollout['outcome'], string> = { shot: 'Shot created', retained: 'Possession retained', intercepted: 'Intercepted', out: 'Ball out of play', incomplete: 'Move incomplete' };
const ACTION: Record<Step['kind'], string> = { move: 'Move', carry: 'Carry', pass: 'Pass', shoot: 'Shoot', press: 'Press the ball', mark: 'Mark', hold: 'Hold position' };
const GUARD: Record<Step['condition'], string> = { always: 'No extra trigger', opponent_near: 'Opponent within radius', opponent_far: 'No opponent within radius', lane_open: 'Passing lane open', lane_blocked: 'Passing lane blocked' };
const OPERATIONS = { example: 'Loading saved example', generate: 'Waiting for AI generation', batch: 'Running simulations', counter: 'Searching for a counterexample', revise: 'Waiting for AI revision', retest: 'Retesting the revised plan' } as const;
type Operation = keyof typeof OPERATIONS;
type Source = Generated & { prompt: string; savedExample: boolean; translatedFrom?: string };
type RevisionResult = Revised & { session: AiSession; batch: BatchResult; before: Rollout; after: Rollout; originalId: string; condition: SampleCondition; evidence: CounterEvidence };
type Job = { kind: Operation; started: number; controller: AbortController; revealNotice: boolean; dispose?: () => void };
type WorkerRequest = { type: 'analyze'; session: AiSession; options: typeof OPTIONS } | { type: 'counterexample'; session: AiSession; planId: string; batch: BatchResult };
type Progress = { completed: number; total: number };
type Message = { text: string; error?: boolean };
type ReplayTrack = { label: string; rollout: Rollout; note?: string };

const VIEWS = [
  { id: 'scenario', label: 'Scenario', subtitle: 'Scenario setup', icon: Goal },
  { id: 'compare', label: 'Compare', subtitle: 'Decision study', icon: Layers },
  { id: 'stress-test', label: 'Stress test', subtitle: 'Counterexample study', icon: Activity },
  { id: 'training', label: 'Training', subtitle: 'Decision training', icon: Flag },
] as const;
type View = typeof VIEWS[number]['id'];
const readView = (): View => VIEWS.find(({ id }) => window.location.hash === `#${id}`)?.id ?? 'compare';
const planLetter = (index: number) => String.fromCharCode(65 + index);

const score = (value: number) => (value * 100).toFixed(1);
const elapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
};
const delta = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${score(Math.abs(value))}`;
const list = (items: string[]) => items.length ? <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul> : <p>None listed.</p>;

function EmptyView({ title, detail, next, action }: { title: string; detail: string; next: View; action: string }) {
  return <div className="lab-empty">
    <h2>{title}</h2><p>{detail}</p>
    <a className="lab-button lab-secondary" href={`#${next}`}>{action} <ArrowRight size={16} /></a>
  </div>;
}

function ModelStamp({ meta }: { meta: ModelMeta }) {
  return <span className="lab-meta" title={`${meta.generatedAt} · ${meta.requestId}`}>{meta.provider} · {meta.model} · Time: {elapsed(meta.elapsedMs)}{meta.usage && <> · Input: {meta.usage.inputTokens} / Output: {meta.usage.outputTokens} tokens · Requests: {meta.usage.requests}</>}</span>;
}

function Replay({ scene, tracks, matchroom = false }: { scene: Scenario; tracks: ReplayTrack[]; matchroom?: boolean }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = Math.max(0, ...tracks.map(({ rollout }) => Math.round(rollout.duration * 10)));
  const tick = Math.min(index, last);
  const frameIndexes = useMemo(() => tracks.map(({ rollout }) => {
    const frames = new Map(rollout.frames.map(frame => [Math.round(frame.time * 10), frame]));
    return frames;
  }), [tracks]);
  useEffect(() => {
    if (!playing || tick >= last) return;
    const timer = window.setTimeout(() => {
      if (tick + 1 >= last) setPlaying(false);
      setIndex(tick + 1);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [last, playing, tick]);

  return <div className={`lab-replay${matchroom ? ' lab-replay-main' : ''}`}>
    <div className={`lab-replay-grid ${tracks.length > 1 ? 'lab-replay-together' : ''}`}>
      {(tracks.length ? tracks : [{ label: 'Starting positions', rollout: undefined, note: undefined }]).map(({ label, rollout, note }, i) => {
        const frame = frameIndexes[i]?.get(tick) ?? rollout?.frames.at(-1);
        return <div className="lab-track" key={label}>
          {!matchroom && <div className="lab-track-caption"><strong>{label}</strong>{rollout && <span className={rollout.turnover ? 'lab-warning-text' : ''}>{OUTCOME[rollout.outcome]} · {score(rollout.utility)} pts</span>}</div>}
          {note && <p className="lab-track-note">{note}</p>}
          <Pitch scenario={scene} frame={frame} simulation={rollout} compact={matchroom || tracks.length > 1} teamPaths />
        </div>;
      })}
    </div>
    {!!last && <div className="lab-replay-controls" aria-label="Replay controls" role="group">
      <button className="lab-icon-button" type="button" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={() => {
        if (playing) setPlaying(false);
        else { if (tick >= last) setIndex(0); setPlaying(true); }
      }}>{playing ? <Pause size={21} /> : <Play size={21} />}</button>
      <button className="lab-icon-button" type="button" aria-label="Reset replay" onClick={() => { setPlaying(false); setIndex(0); }}><RotateCcw size={20} /></button>
      <input aria-label="Replay time" aria-valuetext={`${(tick / 10).toFixed(1)} seconds`} type="range" min={0} max={last} value={tick} onChange={event => { setPlaying(false); setIndex(Number(event.target.value)); }} />
      <span>{(tick / 10).toFixed(1)} / {(last / 10).toFixed(1)} s</span>
    </div>}
    {!matchroom && tracks.length > 0 && <ReplayEvents tracks={tracks} />}
  </div>;
}

function ReplayEvents({ tracks }: { tracks: ReplayTrack[] }) {
  return <details className="lab-disclosure"><summary>View simulation events</summary><div className="lab-event-grid">
    {tracks.map(({ label, rollout }) => <div key={label}><strong>{label} · {OUTCOME[rollout.outcome]} · {score(rollout.utility)} pts</strong>
      {rollout.events.length ? <ol>{rollout.events.map((event, i) => <li key={i}><time>{event.time.toFixed(1)} s</time>{event.message}</li>)}</ol> : <p>No actions were recorded.</p>}
    </div>)}
  </div></details>;
}

function playerName(scene: Scenario, playerId: number, full = true) {
  const player = scene.players.find(({ id }) => id === playerId);
  return player ? `${full ? (player.team === 'home' ? 'Home ' : 'Away ') : ''}#${player.number} · ${player.role}` : `Player #${playerId}`;
}

function Program({ scene, plan, changed }: { scene: Scenario; plan: TacticalPlan; changed?: Set<string> }) {
  return <ol className="lab-program">{plan.steps.map((step, i) => {
    const dependency = step.after ? plan.steps.findIndex(item => item.id === step.after) : -1;
    return <li key={step.id} className={changed?.has(step.id) ? 'lab-program-changed' : undefined}>
      <span className="lab-program-index">{String(i + 1).padStart(2, '0')}</span>
      <div className="lab-program-main"><strong>{playerName(scene, step.actorId, false)} <span>·</span> {ACTION[step.kind]}</strong>
        <span>{step.targetId !== null ? `Target: ${playerName(scene, step.targetId)} · ` : 'Target: '}({step.target.x}, {step.target.y}) m</span>
      </div>
      <div className="lab-program-when"><strong>{step.start.toFixed(1)}–{step.end.toFixed(1)} s</strong>
        <span>{GUARD[step.condition]}{step.condition !== 'always' ? ` · ${step.radius} m` : ''}{dependency >= 0 ? ` · After step ${dependency + 1} completes` : ''}</span>
      </div>
    </li>;
  })}</ol>;
}

function ScoreFacts({ result }: { result: PlanResult }) {
  return <dl className="lab-score-facts"><div><dt>Shots</dt><dd>{result.shots}/{result.samples}</dd></div>
    <div><dt>Turnovers</dt><dd>{result.turnovers}/{result.samples}</dd></div><div><dt>Retained</dt><dd>{result.retained}/{result.samples}</dd></div></dl>;
}

function conditionRange(conditions: SampleCondition[], field: 'reaction' | 'pace' | 'passError') {
  const values = conditions.map(condition => condition[field]);
  return values.length ? `${Math.min(...values).toFixed(2)} to ${Math.max(...values).toFixed(2)}` : 'No samples';
}

function ConditionStamp({ session, condition }: { session: AiSession; condition: SampleCondition }) {
  return <dl className="lab-condition">
    <div><dt>Defensive program</dt><dd>{session.opponents.find(plan => plan.id === condition.opponentId)?.title}</dd></div>
    <div><dt>Opponent reaction</dt><dd>{condition.reaction.toFixed(2)} s</dd></div>
    <div><dt>Opponent speed factor</dt><dd>{condition.pace.toFixed(2)}×</dd></div>
    <div><dt>Lateral pass error</dt><dd>{condition.passError.toFixed(2)} m</dd></div>
    <div><dt>Condition seed</dt><dd>{condition.seed}</dd></div>
  </dl>;
}

export default function Lab() {
  const [view, setView] = useState<View>(readView);
  const [prompt, setPrompt] = useState(EXAMPLE_PROMPT);
  const [status, setStatus] = useState<ModelStatus>();
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [source, setSource] = useState<Source>();
  const [batch, setBatch] = useState<BatchResult>();
  const [planId, setPlanId] = useState('');
  const [counter, setCounter] = useState<CounterEvidence>();
  const [revisions, setRevisions] = useState<RevisionResult[]>([]);
  const [choice, setChoice] = useState('');
  const [replayMode, setReplayMode] = useState<'example' | 'worst'>('example');
  const [job, setJob] = useState<Job>();
  const [progress, setProgress] = useState<Progress>();
  const [spent, setSpent] = useState(0);
  const [message, setMessage] = useState<Message>();
  const active = useRef<Job | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const statusRequest = useRef<AbortController | undefined>(undefined);
  const latestRevision = revisions.at(-1);
  const session = latestRevision?.session ?? source?.session;
  const atPlanLimit = (session?.plans.length ?? 0) >= MAX_PLANS;
  const selected = session?.plans.find(plan => plan.id === planId);
  const planResult = batch?.results.find(item => item.plan.id === planId);
  const waitingOnModel = job?.kind === 'generate' || job?.kind === 'revise';
  const busy = Boolean(job);

  useEffect(() => {
    const onHashChange = () => {
      setView(readView());
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!job?.revealNotice && !message?.error) return;
    notice.current?.scrollIntoView({ block: 'nearest' });
    notice.current?.focus({ preventScroll: true });
  }, [job, message]);

  function invalidate() {
    setSource(undefined);
    setRevisions([]);
    setBatch(undefined);
    setPlanId('');
    setCounter(undefined);
    setChoice('');
    setReplayMode('example');
  }

  function stop() {
    const current = active.current;
    active.current = undefined;
    if (current) {
      current.controller.abort();
      current.dispose?.();
    }
  }

  function begin(kind: Operation, revealNotice = false) {
    stop();
    const current: Job = { kind, controller: new AbortController(), started: performance.now(), revealNotice };
    active.current = current;
    setMessage(undefined);
    setProgress(undefined);
    setSpent(0);
    setJob(current);
    return current;
  }

  function finish(current: Job, err?: unknown) {
    if (active.current !== current) return;
    if (err) setMessage({ text: err instanceof Error ? err.message : 'The operation did not finish. Please try again.', error: true });
    stop();
    setJob(undefined);
    setProgress(undefined);
  }

  async function refreshStatus() {
    statusRequest.current?.abort();
    const controller = new AbortController();
    statusRequest.current = controller;
    setStatusLoading(true);
    setStatusError('');
    try {
      const result = await checkModel(controller.signal);
      if (!controller.signal.aborted) setStatus(result);
    } catch (err) {
      if (!controller.signal.aborted) {
        setStatus(undefined);
        setStatusError(err instanceof Error ? err.message : 'The model service is not responding.');
      }
    } finally {
      if (!controller.signal.aborted) setStatusLoading(false);
    }
  }

  function work<T extends BatchResult | CounterEvidence>(current: Job, request: WorkerRequest) {
    return new Promise<T>((resolve, reject) => {
      if (active.current !== current) return reject(new Error('Operation cancelled.'));
      const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
      current.dispose = () => worker.terminate();
      current.controller.signal.addEventListener('abort', () => reject(new Error('Operation cancelled.')), { once: true });
      worker.onerror = () => reject(new Error('The simulation worker could not run. Please try again.'));
      worker.onmessageerror = () => reject(new Error('Could not read simulation results. Please try again.'));
      worker.onmessage = ({ data }) => {
        if (active.current !== current || data.id !== 1) return;
        if (data.type === 'progress') setProgress(data.payload);
        else if (data.type === 'error') reject(new Error(data.payload));
        else if (data.type === 'complete') resolve(data.payload);
      };
      worker.postMessage({ ...request, id: 1 });
    });
  }

  async function runBatch(s: AiSession, revealNotice = false) {
    const current = begin('batch', revealNotice);
    try {
      const result = await work<BatchResult>(current, { type: 'analyze', session: s, options: OPTIONS });
      if (active.current !== current) return;
      setBatch(result);
      finish(current);
    } catch (err) { finish(current, err); }
  }

  function receive(data: Source) {
    setSource(data);
    setPrompt(data.prompt);
    setPlanId(data.session.plans[0].id);
    void runBatch(data.session);
  }

  async function load(revealNotice = false) {
    const current = begin('example', revealNotice);
    invalidate();
    try {
      const saved = await loadSavedExample(current.controller.signal);
      if (active.current === current) receive(saved);
    } catch (err) { finish(current, err); }
  }

  useEffect(() => {
    void refreshStatus();
    void load();
    return () => { stop(); statusRequest.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!waitingOnModel || !job) return;
    const timer = window.setInterval(() => setSpent(performance.now() - job.started), 500);
    return () => window.clearInterval(timer);
  }, [job, waitingOnModel]);

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (prompt.trim().length < 8 || busy) return;
    const text = prompt.trim();
    const current = begin('generate', true);
    invalidate();
    try {
      const result = await generateSession(text, current.controller.signal);
      if (active.current === current) receive({ ...result, prompt: text, savedExample: false });
    } catch (err) { finish(current, err); }
  }

  function changePrompt(value: string) {
    if (value === prompt) return;
    stop();
    invalidate();
    setJob(undefined);
    setProgress(undefined);
    setMessage({ text: 'Description updated. Generate new plans to analyze this scenario.' });
    setPrompt(value);
  }

  function selectPlan(id: string) {
    if (id === planId) return;
    setPlanId(id);
    setReplayMode('example');
    setCounter(undefined);
    setChoice('');
    setMessage(undefined);
  }

  async function search() {
    if (!session || !selected || !batch || busy) return;
    const current = begin('counter', true);
    setCounter(undefined);
    setChoice('');
    try {
      const evidence = await work<CounterEvidence>(current, { type: 'counterexample', session, planId: selected.id, batch });
      if (active.current !== current) return;
      setCounter(evidence);
      finish(current);
    } catch (err) { finish(current, err); }
  }

  async function revise() {
    if (!session || !batch || !counter?.found || !counter.condition || !counter.failure || busy || atPlanLimit) return;
    const { planId: originalId, condition } = counter;
    const current = begin('revise', true);
    setChoice('');
    try {
      const result = await revisePlan(session, originalId, condition, current.controller.signal);
      if (active.current !== current) return;
      const revisedSession = createRevisionSession(session, originalId, result.revision.plan);
      const retest = begin('retest');
      try {
        const retested = await work<BatchResult>(retest, { type: 'analyze', session: revisedSession, options: { ...OPTIONS, seed: batch.seed } });
        if (active.current !== retest) return;
        if (!sharedConditionPool(batch.conditions, retested.conditions)) throw new Error('The retest did not reuse the original conditions, so a like-for-like comparison is unavailable.');
        const original = retested.results.find(item => item.plan.id === originalId)!.plan;
        const before = simulatePlan(revisedSession, original, condition);
        const after = simulatePlan(revisedSession, result.revision.plan, condition);
        setBatch(retested);
        setRevisions(previous => [...previous, { ...result, session: revisedSession, batch: retested, before, after, originalId, condition, evidence: counter }]);
        finish(retest);
      } catch (err) { finish(retest, err); }
    } catch (err) { finish(current, err); }
  }

  function exportJson() {
    if (!source) return;
    const payload = {
      format: 'touchline-ai-experiment-v1', engineVersion: ENGINE_VERSION,
      prompt: source.prompt, session, generatedSession: source.session, model: source.meta, savedExample: source.savedExample, translatedFrom: source.translatedFrom,
      batchOptions: OPTIONS, selectedPlanId: planId, batch, counterexample: counter, revisions,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'touchline-ai-experiment.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const evidenceTracks = useMemo<ReplayTrack[]>(() => {
    if (!counter?.found || !session) return [];
    const tracks: ReplayTrack[] = [];
    if (counter.baseline) tracks.push({ label: 'Successful baseline', rollout: counter.baseline, note: 'Original plan · Baseline conditions' });
    if (counter.failure) tracks.push({ label: 'Counterexample replay', rollout: counter.failure, note: 'Original plan · Counterexample conditions' });
    if (counter.alternative) tracks.push({ label: 'Alternative under the same conditions', rollout: counter.alternative,
      note: session.plans.find(plan => plan.id === counter.alternativePlanId)?.title });
    return tracks;
  }, [counter, session]);

  const training = useMemo(() => {
    if (!choice || !counter?.condition || !session) return [];
    const conditions = counter.condition;
    return session.plans.map(plan => ({ plan, rollout: simulatePlan(session, plan, conditions) }))
      .sort((a, b) => b.rollout.utility - a.rollout.utility);
  }, [choice, counter, session]);
  const chosen = training.find(item => item.plan.id === choice);

  const currentTracks = planResult ? [{ label: replayMode === 'example' ? 'Representative replay' : 'Lowest-scoring replay', rollout: planResult[replayMode] }] : [];
  const statusLabel = statusLoading ? 'Checking connection' : status?.ready ? 'Model ready' : 'Model unavailable';
  const openRevision = (item: RevisionResult) => {
    selectPlan(item.revision.plan.id);
    window.location.hash = 'compare';
  };

  return <div className="lab-shell">
    <aside className="lab-rail" aria-label="Touchline Lab">
      <a className="lab-brand" href="#compare"><span className="lab-brand-icon"><ScanLine size={32} strokeWidth={1.6} aria-hidden="true" /></span><span>Touchline<br /> Lab</span></a>
      <nav aria-label="Experiment steps" className="lab-nav">
        {VIEWS.map(({ id, label, icon: Icon }) => <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>
          <Icon size={28} strokeWidth={1.65} aria-hidden="true" />{label}
        </a>)}
      </nav>
      <div className="lab-utilities">
        <button type="button" aria-label="Export experiment JSON" onClick={exportJson} disabled={!source}><Download size={16} aria-hidden="true" /> Export JSON</button>
        <a href="?mode=baseline"><ArrowRight size={16} aria-hidden="true" /> Rule-based demo</a>
      </div>
    </aside>

    <main className="lab-main">
      <header className="lab-header">
        <div><h1 ref={heading} tabIndex={-1}>{session?.scene.title ?? 'Touchline Lab'}</h1><p>{VIEWS.find(({ id }) => id === view)?.subtitle}</p></div>
        {view !== 'scenario' && <a href="#scenario">Edit scenario</a>}
      </header>

      <div className="lab-content">
        {(job || message) && <div ref={notice} tabIndex={-1} className={`lab-notice ${message?.error ? 'lab-notice-error' : ''}`}>
          {job ? <><LoaderCircle size={18} className="lab-spinner" aria-hidden="true" /><div>
            <strong role="status">{OPERATIONS[job.kind]}</strong>
            {waitingOnModel && <span>Elapsed: {elapsed(spent)} · The model is writing executable programs.</span>}
            {progress && <span>{progress.completed} / {progress.total} simulations</span>}
          </div>{progress && <progress max={progress.total} value={progress.completed} aria-label="Simulation progress" />}
            <button type="button" className="lab-button lab-secondary" onClick={() => {
              stop();
              setJob(undefined);
              setProgress(undefined);
              setMessage({ text: 'The operation was cancelled.' });
            }}>Cancel</button>
          </> : <><ShieldAlert size={18} aria-hidden="true" /><div role={message?.error ? 'alert' : 'status'}>{message?.error
            ? <><strong>Operation incomplete</strong><span>{message.text}</span></> : <span>{message?.text}</span>}</div></>}
        </div>}

        {view === 'scenario' && <section aria-label="Scenario setup" className="lab-scenario">
          <div className="lab-scenario-grid">
            <div className="lab-coach">
              <div className="lab-section-head"><div><h2>Describe the scenario</h2><p>Brief your coaching team: describe the positions, opponents and training goal.</p></div>
                <button type="button" className={`lab-status ${status?.ready && !statusLoading ? 'is-ready' : ''}`} onClick={refreshStatus} disabled={statusLoading} title={status?.message || statusError || 'Refresh model status'}><i />{statusLabel}</button>
              </div>
              <form onSubmit={generate}>
                <label htmlFor="lab-prompt" className="lab-form-label">Coach brief</label>
                <textarea id="lab-prompt" value={prompt} minLength={8} maxLength={6000} rows={10} onChange={event => changePrompt(event.target.value)} placeholder="For example: Both midfielders are tightly marked. How can the goalkeeper build out from the back?" />
                <div className="lab-form-meta"><span>At least 8 characters</span><span>{prompt.length} / 6000</span></div>
                <div className="lab-actions">
                  <button type="submit" className="lab-button lab-primary" disabled={busy || prompt.trim().length < 8}><Sparkles size={17} /> Generate with AI <ArrowRight size={16} /></button>
                  <button type="button" className="lab-button lab-secondary" onClick={() => void load(true)} disabled={busy}>Load saved example</button>
                </div>
              </form>
              {!statusLoading && !status?.ready && <p className="lab-warning-text lab-short-note" role="status">{status?.message || statusError} You can still simulate the saved example.</p>}
              <details className="lab-disclosure"><summary>Source and model details</summary><div className="lab-provenance">
                <strong>{source ? source.savedExample ? source.translatedFrom ? 'Saved AI example · English translation' : 'Saved AI-generated example' : 'Generated live in this session' : 'DeepSeek API'}</strong>
                <p>{source?.savedExample ? source.translatedFrom ? 'English translation of a recorded AI response. Positions, actions and model metadata are unchanged. Simulations run locally.' : 'A recorded response from a real model call. Simulations run locally without another generation request.' : source ? 'Attack and defensive programs came from this model request.' : 'The local service connects to DeepSeek. Generation may take a few minutes.'}</p>
                {source && <ModelStamp meta={source.meta} />}
                {revisions.length > 0 && <p>Live revisions in this experiment: {revisions.length}.</p>}
              </div></details>
            </div>
            <div className="lab-preview">
              <div className="lab-section-head"><div><h2>Starting positions</h2>{session && <p>{session.scene.subtitle}</p>}</div></div>
              {session ? <>
                <Pitch scenario={session.scene} />
                <div className="lab-preview-caption"><p>{session.scene.sourceLabel} · {session.scene.players.length} players / 2 goalkeepers</p><div className="lab-board-legend"><span><i /> Home</span><span><i /> Away</span><span><i /> Ball</span></div></div>
                <a className="lab-button lab-primary" href="#compare">Continue to comparison <ArrowRight size={17} /></a>
              </> : <div className="lab-empty lab-empty-preview"><Goal size={32} strokeWidth={1.5} aria-hidden="true" /><p>Generate or load a scenario to see both teams.</p></div>}
            </div>
          </div>
          {session && <details className="lab-disclosure lab-basis">
            <summary>Scenario basis: facts, AI assumptions and model limits</summary>
            <div className="lab-source-details">
              <div><h3>Facts you supplied</h3>{list(session.facts)}</div>
              <div><h3>AI assumptions</h3>{list(session.assumptions)}</div>
              <div><h3>Model limits</h3>{list(session.limitations)}<p>Players without instructions stay in place. Use these simulations to compare training options.</p></div>
            </div>
          </details>}
        </section>}

        {view === 'compare' && <section aria-label="Compare tactical plans">
          {session && selected ? <div className="lab-matchroom">
            <div className="lab-canvas">
              <Replay key={`${selected.id}-${replayMode}-${batch?.seed}`} scene={session.scene} tracks={currentTracks} matchroom />
              <div className="lab-plan-tabs" role="group" aria-label="Select an attack plan">{session.plans.map((plan, i) =>
                <button type="button" key={plan.id} aria-pressed={plan.id === selected.id} disabled={busy} onClick={() => selectPlan(plan.id)}>
                  <span>{planLetter(i)} / {plan.title}{revisions.some(item => item.revision.plan.id === plan.id) && <small>AI revision</small>}</span>
                </button>)}</div>
              {planResult && <div className="lab-board-tools" role="group" aria-label="Choose a replay">
                <span>Replay</span><button type="button" className="lab-mode-button" aria-pressed={replayMode === 'example'} onClick={() => setReplayMode('example')}>Representative</button><button type="button" className="lab-mode-button" aria-pressed={replayMode === 'worst'} onClick={() => setReplayMode('worst')}>Lowest score</button>
              </div>}
            </div>
            <aside className="lab-inspector" aria-label="Selected plan">
              <p className="lab-kicker">Plan {planLetter(session.plans.indexOf(selected))}</p>
              <h2>{selected.title}</h2>
              <p className="lab-plan-summary">{selected.summary}</p>
              {planResult && batch ? <>
                <dl className="lab-metrics">
                  <div><dt>Score</dt><dd>{score(planResult.score)}</dd></div>
                  <div><dt>Shots</dt><dd>{planResult.shots} / {planResult.samples}</dd></div>
                  <div><dt>Turnovers</dt><dd>{planResult.turnovers} / {planResult.samples}</dd></div>
                </dl>
                <div className="lab-inspector-action">
                  <button type="button" className="lab-button lab-primary" disabled={busy} onClick={() => {
                    window.location.hash = 'stress-test';
                    void search();
                  }}>Find weak points <ArrowRight size={22} /></button>
                  <p>Compared under {batch.conditions.length} shared conditions</p>
                </div>
              </> : <div className="lab-inspector-action"><p>Run the simulations to compare this plan under shared conditions.</p><button type="button" className="lab-button lab-secondary" disabled={busy} onClick={() => void runBatch(session, true)}><RotateCcw size={16} /> Rerun the same seed</button></div>}
              <details className="lab-disclosure"><summary>View actions</summary><Program key={selected.id} scene={session.scene} plan={selected} /></details>
              <details className="lab-disclosure"><summary>View {session.opponents.length} AI defensive programs</summary><div className="lab-defense">{session.opponents.map(plan => <details key={plan.id}>
                <summary>{plan.title}</summary><p>{plan.summary}</p><Program scene={session.scene} plan={plan} />
              </details>)}</div></details>
              {batch && <details className="lab-disclosure"><summary>View defensive coverage and plan scores</summary><div className="lab-comparison-details">
                <h3>{session.title}</h3><p>{session.brief}</p>
                <p>Ranked by mean simulation score (0–100). Training goal: {session.objective === 'retain' ? 'retain possession' : 'create shots'}.</p>
                <p className="lab-receipt">{batch.runs} simulations · {batch.conditions.length} shared conditions · Seed {batch.seed}</p>
                <div className="lab-ranked">{batch.results.map((item, i) => <div className="lab-rank" key={item.plan.id}>
                  <span className="lab-rank-index">{i + 1}</span><div>
                    <button type="button" aria-pressed={item.plan.id === planId} disabled={busy} onClick={() => selectPlan(item.plan.id)}>{item.plan.title}</button>
                    <ScoreFacts result={item} />
                  </div>
                  <strong className="lab-rank-score">{score(item.score)}<small> pts</small></strong>
                </div>)}</div>
                <ul className="lab-coverage">{planResult?.byOpponent.map(item => <li key={item.id}><strong>{item.title}</strong><span>{item.samples} trials · {item.turnovers} turnovers · {score(item.score)} pts</span></li>)}</ul>
                <p>Sampled range: reaction {conditionRange(batch.conditions, 'reaction')} s · speed factor {conditionRange(batch.conditions, 'pace')} · Lateral pass error {conditionRange(batch.conditions, 'passError')} m.</p>
                <p>All attack plans use the same seeds and parameters. Scores reflect simulated shot opportunities, turnovers and progression, not real match scoring probabilities.</p>
                <button type="button" className="lab-button lab-secondary" disabled={busy} onClick={() => void runBatch(session, true)}><RotateCcw size={16} /> Rerun the same seed</button>
              </div></details>}
              {planResult && <ReplayEvents tracks={currentTracks} />}
            </aside>
          </div> : <EmptyView title="No plans to compare yet" detail="Generate plans or load the saved example to open the tactics board." next="scenario" action="Open scenario" />}
        </section>}

        {view === 'stress-test' && <section aria-label="Stress test" className="lab-study">
          {session && selected && planResult ? <>
            <div className="lab-section-head lab-study-head"><div><p className="lab-kicker">Selected plan</p><h2>{selected.title}</h2><p>Search for conditions that expose a weakness, then replay the evidence.</p></div>
              <button type="button" className="lab-button lab-primary" onClick={() => void search()} disabled={busy}><FlaskConical size={17} /> Find a counterexample</button>
            </div>
            {counter ? <div className="lab-case">
              <div className="lab-section-head"><div><p className="lab-kicker lab-warning-text">Counterexample search</p><h3>{counter.found ? 'Counterexample found and replayed' : 'No counterexample found this time'}</h3><p>{counter.message}</p></div></div>
              {counter.found && counter.condition && <>
                <ConditionStamp session={session} condition={counter.condition} />
                <Replay key={`${counter.planId}-${counter.path}`} scene={session.scene} tracks={evidenceTracks} />
                <div className="lab-counter-actions">
                  <div className="lab-actions"><button className="lab-button lab-primary" type="button" onClick={() => void revise()} disabled={busy || atPlanLimit}><GitCompareArrows size={17} /> Revise with this evidence</button>
                    <a className="lab-button lab-secondary" href="#training">Train this decision <ArrowRight size={17} /></a></div>
                  <p>{atPlanLimit ? `The ${MAX_PLANS}-plan limit has been reached. Replay, test, or start a new experiment.` : `Original plans and shared conditions are preserved. ${session.plans.length} / ${MAX_PLANS} plans.`}</p>
                </div>
              </>}
              <details className="lab-disclosure"><summary>View search details</summary>
                <p className="lab-meta">Search seed {counter.seed} · Search runs: {counter.numRuns} · Shrinks: {counter.numShrinks}{counter.path !== null ? ` · Path ${counter.path}` : ''}</p>
                {counter.changes.length > 0 && list(counter.changes)}
              </details>
            </div> : <div className="lab-empty lab-case-empty"><h3>{job?.kind === 'counter' ? 'Checking defensive conditions' : 'Ready for a stress test'}</h3><p>The search looks for a condition where the plan breaks down and verifies it with a replay.</p></div>}

            {latestRevision && <RevisionComparison data={latestRevision} round={revisions.length} openPlan={() => openRevision(latestRevision)} disabled={busy} />}
            {revisions.length > 1 && <details className="lab-disclosure lab-revision-history"><summary>View earlier revisions</summary>
              {revisions.slice(0, -1).map((item, index) => <RevisionComparison key={item.revision.plan.id} data={item} round={index + 1} openPlan={() => openRevision(item)} disabled={busy} />)}
            </details>}
          </> : <EmptyView title="A simulated plan is needed" detail="Choose an attack plan after the comparison runs, then bring it here to test." next={session ? 'compare' : 'scenario'} action={session ? 'Open comparison' : 'Open scenario'} />}
        </section>}

        {view === 'training' && <section aria-label="Decision training">
          {session && counter?.found && counter.condition ? <div className="lab-matchroom lab-training">
            <div className="lab-canvas"><Replay key={choice || counter.path} scene={session.scene} tracks={chosen ? [{ label: chosen.plan.title, rollout: chosen.rollout }] : []} /></div>
            <div className="lab-inspector lab-decision">
              <p className="lab-kicker">Decision training</p><h2>Your decision</h2>
              <p className="lab-plan-summary">Under the conditions just found, which plan would you ask the players to execute?</p>
              <ConditionStamp session={session} condition={counter.condition} />
              <div className="lab-training-options" role="group" aria-label="Choose a plan">{session.plans.map((plan, i) =>
                <button key={plan.id} type="button" className="lab-button lab-secondary" aria-pressed={choice === plan.id} onClick={() => setChoice(plan.id)}><span>{planLetter(i)}</span> {plan.title} <ArrowRight size={16} /></button>)}</div>
              {chosen && <div className="lab-training-result" aria-live="polite"><h3>Results under these conditions</h3><p>Your choice, “{chosen.plan.title}”, scored {score(chosen.rollout.utility)}: {OUTCOME[chosen.rollout.outcome]}. These results apply only to this counterexample.</p>
                <ol>{training.map(({ plan, rollout }) => <li key={plan.id}><span>{plan.title}{choice === plan.id && <Check size={15} aria-label="Your choice" />}</span><span>{OUTCOME[rollout.outcome]} <strong>{score(rollout.utility)} pts</strong></span></li>)}</ol>
              </div>}
            </div>
          </div> : <EmptyView title="A counterexample is needed" detail="Find a counterexample to choose a plan and see how it performs under those exact conditions." next="stress-test" action="Open stress test" />}
        </section>}
      </div>
    </main>
  </div>;
}

function RevisionComparison({ data, round, openPlan, disabled }: { data: RevisionResult; round: number; openPlan?: () => void; disabled?: boolean }) {
  const original = data.batch.results.find(item => item.plan.id === data.originalId)!;
  const revised = data.batch.results.find(item => item.plan.id === data.revision.plan.id)!;
  const exactChange = data.after.utility - data.before.utility;
  const batchChange = revised.score - original.score;
  const exactImproved = exactChange > 1e-6;
  const batchImproved = batchChange > 1e-6;
  return <div className="lab-panel lab-revision">
    <div className="lab-section-head"><div className="lab-kicker"><GitCompareArrows size={15} /> AI REVISION / RETEST · ROUND {round}</div>
      <h3>{data.revision.plan.title}</h3><p><strong>AI rationale (written before retesting)</strong><br />{data.revision.explanation}</p><ModelStamp meta={data.meta} />
      {openPlan && <button type="button" className="lab-button lab-secondary lab-view-revised" onClick={openPlan} disabled={disabled}>View the revised plan <ArrowRight size={15} /></button>}
      <p className="lab-verdict">{exactImproved ? 'The score improved on this counterexample.' : 'The score did not improve on this counterexample.'} {batchImproved ? 'The mean score improved across the shared conditions.' : 'The mean score did not improve across the shared conditions.'}</p>
    </div>
    <div className="lab-delta">
      <div><span>Counterexample score</span><strong>{score(data.before.utility)} → {score(data.after.utility)}</strong><small>{delta(exactChange)} pts</small></div>
      <div><span>Batch mean · Same {data.batch.conditions.length} conditions</span><strong>{score(original.score)} → {score(revised.score)}</strong><small>{delta(batchChange)} pts</small></div>
      <div><span>Batch turnovers</span><strong>{original.turnovers}/{original.samples} → {revised.turnovers}/{revised.samples}</strong><small>Shots {original.shots} → {revised.shots} · Retained {original.retained} → {revised.retained}</small></div>
    </div>
    <ConditionStamp session={data.session} condition={data.condition} />
    <Replay scene={data.session.scene} key={data.revision.plan.id} tracks={[
      { label: 'Original plan', rollout: data.before, note: original.plan.title },
      { label: 'After AI revision', rollout: data.after, note: revised.plan.title },
    ]} />
    <div className="lab-revision-programs">
      <h3>Changes described by AI</h3>{list(data.revision.changes)}<p>Amber highlights actions that changed between the two programs.</p>
      <div className="lab-revision-grid"><div><h4>Original actions</h4><Program scene={data.session.scene} plan={original.plan} changed={changedStepIds(original.plan, revised.plan)} /></div>
        <div><h4>Revised actions</h4><Program scene={data.session.scene} plan={revised.plan} changed={changedStepIds(revised.plan, original.plan)} /></div></div>
    </div>
  </div>;
}
