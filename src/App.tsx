import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Crosshair, Flag, FlaskConical, GitBranch, Layers3, LoaderCircle, Pause, Play, RefreshCw, RotateCcw, ScanLine, ShieldCheck, SlidersHorizontal, Sparkles, Target, VolumeX, X, Zap } from 'lucide-react';
import { ACTION_LABELS, DEFAULT_OPTIONS, type ActionKind, type AnalysisOptions, type AnalysisResult, type Counterexample, type Point, type Recommendation, type Scenario } from './domain';
import { SCENARIOS } from './data/scenarios';
import { parseIntent } from './intent';
import Pitch from './components/Pitch';
import { frameAt, recommendationForAction } from './replay';

const actionIcons = { cross: ArrowUpRight, cutin: Target, cutback: GitBranch, recycle: RotateCcw };
const percent = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 100);
const initialPrompt = 'Compare cutting inside, low crosses, cutbacks and recycling possession. Keep the right back behind the ball.';

function RecommendationCard({ item, rank, active, onSelect }: { item: Recommendation; rank: number; active: boolean; onSelect: () => void }) {
  const Icon = actionIcons[item.plan.kind];
  return <button className={`recommendation ${active ? 'selected' : ''}`} onClick={onSelect} data-testid={`recommendation-${rank}`} aria-pressed={active}>
    <div className="rec-head"><span className="rec-icon"><Icon size={18} /></span><span className="rec-name">{ACTION_LABELS[item.plan.kind]}</span><span className="rec-rank">{rank === 0 ? 'Compare first' : `Option 0${rank + 1}`}</span></div>
    <p>{item.plan.description}</p>
    <div className="rec-meter"><span>Simulated chance index</span><strong>{percent(item.quality)}<small>/100</small></strong></div>
    <div className="meter"><i style={{ width: `${percent(item.quality)}%` }} /></div>
    <div className="rec-facts"><span>Completed <b>{item.completed}/{item.samples}</b></span><span>Turnovers <b>{item.turnovers}/{item.samples}</b></span></div>
    {active && <div className="rec-detail"><span className="tiny-tag">Reasoning</span><p>{item.reason}</p><span className="rec-caveat"><ShieldCheck size={13} />{item.caveat}</span></div>}
  </button>;
}

export default function App() {
  const [cases, setCases] = useState<Scenario[]>(SCENARIOS);
  const [scenario, setScenario] = useState<Scenario>(() => structuredClone(SCENARIOS[0]));
  const [options, setOptions] = useState<AnalysisOptions>({ ...DEFAULT_OPTIONS });
  const [context, setContext] = useState<'pre' | 'half'>('half');
  const [view, setView] = useState<'analysis' | 'training'>('analysis');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [selected, setSelected] = useState(0);
  const [inspectedPlan, setInspectedPlan] = useState<Recommendation | null>(null);
  const [busy, setBusy] = useState<'analyze' | 'counterexample' | null>(null);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [counter, setCounter] = useState<Counterexample | null>(null);
  const [showCounter, setShowCounter] = useState(false);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [notice, setNotice] = useState('');
  const [interpreted, setInterpreted] = useState<string[]>([]);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paths, setPaths] = useState(true);
  const [modified, setModified] = useState(false);
  const [modelInfo, setModelInfo] = useState(false);
  const [choice, setChoice] = useState<ActionKind | null>(null);
  const [trainingVariant, setTrainingVariant] = useState(false);
  const worker = useRef<Worker | null>(null);
  const runId = useRef(0);
  const active = inspectedPlan ?? result?.recommendations[selected];
  const simulation = showCounter && counter?.found ? counter.selected : active?.example;
  const displayScenario = showCounter && counter?.variant ? counter.variant : scenario;
  const duration = Math.max(.1, simulation?.duration ?? 8, showCounter ? counter?.alternative?.duration ?? 0 : 0);

  function stopWorker() { worker.current?.terminate(); worker.current = null; runId.current += 1; setBusy(null); }
  function invalidate() { stopWorker(); setResult(null); setCounter(null); setShowCounter(false); setPlaying(false); setTime(0); setSelected(0); setInspectedPlan(null); setChoice(null); }
  function start(type: 'analyze' | 'counterexample', nextScenario = scenario, nextOptions = options, recommendation = active) {
    stopWorker();
    const id = runId.current;
    setBusy(type); setPlaying(false); setTime(0); setNotice(''); setProgress({ completed: 0, total: 0 });
    if (type === 'analyze') { setResult(null); setSelected(0); setInspectedPlan(null); setCounter(null); setShowCounter(false); setChoice(null); }
    const nextWorker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    worker.current = nextWorker;
    nextWorker.onmessage = ({ data }) => {
      if (data.id !== runId.current) return;
      if (data.type === 'progress') { setProgress(data.payload); return; }
      setBusy(null);
      if (data.type === 'error') setNotice(`Calculation incomplete: ${data.payload}`);
      else if (type === 'analyze') setResult(data.payload as AnalysisResult);
      else { const found = data.payload as Counterexample; setCounter(found); setShowCounter(found.found); if (!found.found) setNotice(found.message); }
      nextWorker.terminate();
      if (worker.current === nextWorker) worker.current = null;
    };
    nextWorker.onerror = event => { if (id === runId.current) { setBusy(null); setNotice(`Calculation error: ${event.message}`); } nextWorker.terminate(); };
    nextWorker.postMessage({ id, type, scenario: nextScenario, options: nextOptions, recommendation });
  }

  useEffect(() => {
    start('analyze', structuredClone(SCENARIOS[0]), DEFAULT_OPTIONS);
    fetch('/data/metrica-example.json').then(response => response.ok ? response.json() : null).then(data => { if (data?.players && data?.source === 'metrica') setCases([...SCENARIOS, data as Scenario]); }).catch(() => {});
    return () => { worker.current?.terminate(); runId.current += 1; };
  }, []);

  useEffect(() => {
    if (!playing) return;
    let animation = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(.1, (now - previous) / 1000); previous = now;
      setTime(current => {
        if (current + delta >= duration) { setPlaying(false); return duration; }
        return current + delta;
      });
      animation = requestAnimationFrame(tick);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [playing, duration]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setModelInfo(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function selectCase(next: Scenario) { invalidate(); setScenario(structuredClone(next)); setModified(false); setNotice(''); setInterpreted([]); setView('analysis'); start('analyze', next, options); }
  function movePlayer(id: number, point: Point) {
    invalidate();
    setScenario(current => ({ ...current, players: current.players.map(p => p.id === id ? { ...p, ...point, vx: 0, vy: 0 } : p), ball: id === current.focusId ? point : current.ball }));
    setModified(true); setNotice('Positions updated. Rerun the simulation to compare this new scenario.');
  }
  function applyIntent() {
    const parsed = parseIntent(prompt, options);
    if (parsed.error) { setNotice(parsed.error); return; }
    if (parsed.unsupported) { setNotice('This local demo does not recognize that instruction. Try “Compare crossing and cutting inside”, “Prioritize keeping possession”, or “Keep the right back behind the ball”.'); return; }
    setInterpreted(parsed.recognized); setOptions(parsed.options); start('analyze', scenario, parsed.options);
  }
  function updateOptions(update: Partial<AnalysisOptions>) { invalidate(); setOptions(current => ({ ...current, ...update })); }
  function exportCase() {
    const file = new Blob([JSON.stringify({ schemaVersion: 1, createdAt: new Date().toISOString(), scenario, provenance: { isHypothesis: modified, originalCaseId: scenario.id, originalScenario: modified ? cases.find(item => item.id === scenario.id) : undefined }, options, result, counterexample: counter, context }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = `touchline-${scenario.id}.json`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice('Analysis exported as JSON, including the scenario, simulation settings and reproducible results.');
  }
  function inspectTrainingChoice() {
    if (!choice) return;
    stopWorker();
    if (trainingVariant && counter?.found) {
      setView('analysis'); setShowCounter(true); setTime(0); return;
    }
    const target = recommendationForAction(result, choice);
    if (!target) return;
    const index = result!.recommendations.findIndex(item => item.plan.id === target.plan.id);
    setInspectedPlan(index < 0 ? target : null);
    if (index >= 0) setSelected(index);
    setCounter(null); setShowCounter(false); setTime(0); setPlaying(false); setView('analysis');
  }
  const focus = scenario.players.find(player => player.id === scenario.focusId);
  const trainingScenario = trainingVariant && counter?.variant ? counter.variant : scenario;
  const latestEvent = simulation?.events.filter(event => event.time <= time + .1).at(-1);

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={event => { event.preventDefault(); setView('analysis'); }}><span className="brand-mark"><ScanLine size={23} /></span><span>touchline<span className="brand-lab">LAB</span></span></a>
      <div className="workspace-pill"><span className="workspace-avatar">TL</span><span>Coach workspace<small>Football intelligence</small></span><ChevronDown size={14} /></div>
      <div className="sidebar-label">Workspace</div>
      <nav aria-label="Main navigation">
        <button className={view === 'analysis' ? 'nav-item active' : 'nav-item'} onClick={() => setView('analysis')}><Layers3 size={18} />Analysis workbench<span className="nav-dot" /></button>
        <button className={view === 'training' ? 'nav-item active' : 'nav-item'} onClick={() => { setView('training'); setPlaying(false); setChoice(null); }}><Target size={18} />Decision training<span className="nav-count">{counter?.found ? '02' : '01'}</span></button>
      </nav>
      <div className="sidebar-section-title"><span className="sidebar-label">Scenario library</span><span>{String(cases.length).padStart(2, '0')}</span></div>
      <div className="scenario-list">{cases.map((item, index) => <button key={item.id} className={`scenario-item ${scenario.id === item.id ? 'active' : ''}`} onClick={() => selectCase(item)} data-testid={`scenario-${index}`}><span className="scenario-index">0{index + 1}</span><span><strong>{item.title}</strong><small>{item.source === 'metrica' ? 'Real anonymous tracking' : 'Synthetic training scenario'}</small></span>{scenario.id === item.id && <span className="scenario-active" />}</button>)}</div>
      <div className="sidebar-bottom"><div className="experiment-badge"><FlaskConical size={16} /><div>Frankenstein experiment<small>Football simulation × counterexample search</small></div></div><button className="nav-item" onClick={() => setModelInfo(true)}><CircleHelp size={17} />About the model and data<ArrowUpRight size={14} /></button><div className="user-profile"><span className="user-avatar">C</span><div>Coach<small>Local demo workspace</small></div><span className="online-dot" /></div></div>
    </aside>

    <main>
      <header className="topbar"><div className="breadcrumb">Workspace<ChevronRight size={13} /><strong>{view === 'analysis' ? 'Analysis workbench' : 'Decision training'}</strong></div><div className="topbar-right"><span className="demo-status"><span />Interactive demo</span><button className="icon-button help-button" onClick={() => setModelInfo(true)} aria-label="Model and data information"><CircleHelp size={18} /></button><div className="user-mini">C</div></div></header>
      <div className="page-content">
        <div className="page-heading"><div><div className="eyebrow"><span /> DECISION INTELLIGENCE</div><h1>{view === 'analysis' ? 'Find another way to play.' : 'Play the decisive moment again.'}</h1><p>{view === 'analysis' ? 'Start with a match situation. Compare options, test weaknesses and find the next move worth practicing.' : 'Read the positions and timing. Explore small changes in the situation to practice spotting your options.'}</p></div><button className="secondary export-button" onClick={exportCase}><ArrowDownToLine size={16} />Export analysis</button></div>

        <div className="mobile-navigation"><select aria-label="Select a scenario" value={scenario.id} onChange={event => { const next = cases.find(item => item.id === event.target.value); if (next) selectCase(next); }}>{cases.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button onClick={() => { setView(view === 'analysis' ? 'training' : 'analysis'); setPlaying(false); }}><Target size={14} />{view === 'analysis' ? 'Decision training' : 'Analysis workbench'}</button></div>
        <div className="context-row"><div className="segmented" aria-label="Analysis context"><button className={context === 'pre' ? 'active' : ''} aria-pressed={context === 'pre'} onClick={() => setContext('pre')}><Flag size={14} />Match preparation</button><button className={context === 'half' ? 'active' : ''} aria-pressed={context === 'half'} onClick={() => setContext('half')}><Clock3 size={14} />Half-time adjustments</button></div><div className="case-meta"><span className="source-badge">{modified ? 'Edited hypothetical variation' : scenario.source === 'metrica' ? 'Public Metrica tracking' : 'Synthetic training scenario'}</span><span className="meta-divider" /><span><Clock3 size={13} />{scenario.minute}</span><span className="score-pill">{scenario.score}</span></div></div>

        {notice && <div className="notice" role="status"><CircleHelp size={15} /><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}

        {view === 'analysis' ? <div className="analysis-layout">
          <div className="analysis-main">
            <section className="panel board-panel">
              <div className="panel-heading"><div><span className="panel-kicker">TACTICAL VIEW</span><h2>{scenario.title}<span className="focus-tag">#{focus?.number} Focus player</span></h2></div><div className="board-tools"><button className={`icon-button ${paths ? 'on' : ''}`} onClick={() => setPaths(!paths)} title="Show or hide simulated paths" aria-label="Toggle paths"><GitBranch size={17} /></button><button className="icon-button" aria-label="Reset positions" title="Reset positions" onClick={() => { const original = cases.find(item => item.id === scenario.id); if (original) selectCase(original); }}><RotateCcw size={17} /></button></div></div>
              <div className="board-tabs"><button className={!showCounter ? 'active' : ''} onClick={() => { setShowCounter(false); setTime(0); setPlaying(false); }}>Current plan</button><button className={showCounter ? 'active' : ''} disabled={!counter?.found} onClick={() => { setShowCounter(true); setTime(0); setPlaying(false); }}><GitBranch size={13} />Counterexample{counter?.found && <span className="new-dot" />}</button><span className="board-mode"><span />{time > 0 ? `Simulated +${time.toFixed(1)}s` : 'Starting positions'}{modified && ' · Edited'}</span></div>
              <div className="pitch-stage">{inspectedPlan && <div className="inspection-banner"><BookOpen size={13} />Training view: {ACTION_LABELS[inspectedPlan.plan.kind]} · Outside the top three recommendations<button onClick={() => { stopWorker(); setInspectedPlan(null); setCounter(null); setShowCounter(false); setPlaying(false); setTime(0); }}>Back to recommendations</button></div>}<Pitch scenario={displayScenario} frame={frameAt(simulation, time)} simulation={simulation} plan={active?.plan} paths={paths} editable={!busy && !playing && time === 0 && !showCounter} onMove={movePlayer} /><div className="pitch-legend"><span><i className="home-dot" />Home</span><span><i className="away-dot" />Away</span><span><i className="ball-dot" />Ball</span><span className="drag-hint">Drag players to adjust assumptions</span></div></div>
              <div className="playback"><button className="play-button" onClick={() => { if (time >= duration) setTime(0); setPlaying(!playing); }} disabled={!simulation} aria-label={playing ? 'Pause replay' : 'Play replay'}>{playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button><span className="time-label">{time.toFixed(1)}<small> / {duration.toFixed(1)}s</small></span><input aria-label="Replay time" type="range" min="0" max={duration} step="0.1" value={time} disabled={!simulation} onChange={event => { setPlaying(false); setTime(Number(event.target.value)); }} /><button className="icon-button" onClick={() => { setTime(0); setPlaying(false); }} aria-label="Reset replay"><RotateCcw size={15} /></button><span className="playback-speed">1×</span></div>
              <div className="event-strip"><Activity size={13} /><span>{latestEvent?.message ?? (showCounter ? 'Observe the changed defensive conditions and compare both routes.' : 'Select a plan to replay its simulated passage of play.')}</span></div>
            </section>

            {showCounter && counter?.found ? <section className="panel counter-panel" data-testid="counterexample-result"><div className="panel-heading"><div><span className="panel-kicker amber">COUNTEREXAMPLE FOUND</span><h2>This change exposes a weakness.</h2></div><span className="soft-badge amber"><GitBranch size={13} />Training variation</span></div><div className="counter-body"><div><p>{counter.message}</p><ul>{counter.changes.map(change => <li key={change}><span />{change}</li>)}</ul><div className="search-receipt">Search runs: {counter.numRuns} · Shrinks: {counter.numShrinks} · Reproducible</div><button className="secondary" onClick={() => { setTrainingVariant(true); setChoice(null); setView('training'); setPlaying(false); }}><Target size={15} />Train with this variation<ArrowRight size={15} /></button></div><div className="alternative-preview"><span>Alternative under the same conditions</span><strong>{counter.alternativePlan ? ACTION_LABELS[counter.alternativePlan.kind] : 'Alternative plan'}</strong><Pitch scenario={counter.variant!} frame={frameAt(counter.alternative, time)} simulation={counter.alternative} compact /></div></div></section> : <section className="panel coach-panel"><div className="panel-heading"><div className="inline-heading"><Sparkles size={17} /><h2>Coach brief</h2></div><span className="soft-badge">Local command parser</span></div><div className="coach-body"><textarea aria-label="Coach instructions" value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Try: Compare crossing and cutting inside. Keep the right back behind the ball." rows={2} /><div className="prompt-suggestions"><button onClick={() => setPrompt('Compare cutting inside and low crosses. Keep the right back behind the ball.')}>Cut inside or cross</button><button onClick={() => setPrompt('Do not cut inside. Prioritize keeping possession.')}>Prioritize possession</button><button onClick={() => setPrompt('Compare cutbacks and recycling possession.')}>Find support options</button></div>{interpreted.length > 0 && <div className="interpreted">{interpreted.map(item => <span key={item}><Check size={12} />{item}</span>)}</div>}<div className="coach-footer"><span><VolumeX size={13} />Limited local commands; no language model on this page</span><button className="primary small" onClick={applyIntent} disabled={!!busy}>Apply & simulate<ArrowRight size={15} /></button></div></div></section>}

            <div className="method-strip"><FlaskConical size={16} /><span><b>Stress-test your plans. </b> Search for adverse changes and turn the resulting counterexamples into training situations.</span><button onClick={() => setModelInfo(true)}>How it works<ArrowUpRight size={13} /></button></div>
          </div>

          <aside className="results-column">
            <section className="panel settings-panel"><div className="panel-heading"><h2><SlidersHorizontal size={15} />Simulation settings</h2><span className="soft-badge">8-second passage of play</span></div><div className="settings-body"><div className="setting-label">Training priority</div><div className="objective-buttons"><button className={options.objective === 'chance' ? 'active' : ''} aria-pressed={options.objective === 'chance'} onClick={() => updateOptions({ objective: 'chance' })}><Zap size={14} />Create chances</button><button className={options.objective === 'retain' ? 'active' : ''} aria-pressed={options.objective === 'retain'} onClick={() => updateOptions({ objective: 'retain' })}><ShieldCheck size={14} />Keep possession</button></div><div className="action-toggles">{(Object.keys(ACTION_LABELS) as ActionKind[]).map(kind => <button key={kind} className={options.allowedActions.includes(kind) ? 'active' : ''} aria-pressed={options.allowedActions.includes(kind)} onClick={() => { const next = options.allowedActions.includes(kind) ? options.allowedActions.filter(action => action !== kind) : [...options.allowedActions, kind]; if (next.length) updateOptions({ allowedActions: next }); }}>{options.allowedActions.includes(kind) && <Check size={10} />}{ACTION_LABELS[kind]}</button>)}</div><label className="switch-row"><span>Keep the fullback behind the ball</span><input aria-label="Keep the fullback behind the ball" type="checkbox" checked={options.holdFullback} onChange={event => updateOptions({ holdFullback: event.target.checked })} /></label><button className="primary run-button" onClick={() => busy ? (stopWorker(), setNotice('Simulation stopped. Adjust the settings and run it again.')) : start('analyze')} data-testid="run-analysis">{busy ? <><LoaderCircle className="spin" size={16} />{busy === 'counterexample' ? 'Searching…' : 'Simulating…'}<span className="cancel-hint">Cancel</span></> : <><Play size={15} fill="currentColor" />{result ? 'Rerun simulation' : 'Run simulation'}<span>↗</span></>}</button>{busy === 'analyze' && <div className="progress-bar"><i style={{ width: `${progress.total ? progress.completed / progress.total * 100 : 2}%` }} /></div>}</div></section>
            <div className="results-heading"><h2>Recommended options<span>{result?.recommendations.length ?? '—'}</span></h2>{result && <span className="calculation-status"><span />Complete</span>}</div>
            {result ? <><div className="batch-receipt" data-testid="analysis-complete"><Activity size={13} /><span>{result.totalRuns.toLocaleString()} simulations</span><i /><span>{(result.elapsedMs / 1000).toFixed(2)}s</span><button onClick={() => setModelInfo(true)} aria-label="About simulation metrics"><CircleHelp size={12} /></button></div><div className="recommendations">{result.recommendations.map((item, index) => <RecommendationCard key={item.plan.id} item={item} rank={index} active={!inspectedPlan && selected === index} onSelect={() => { stopWorker(); setInspectedPlan(null); setSelected(index); setShowCounter(false); setCounter(null); setTime(0); setPlaying(false); }} />)}</div><p className="metrics-note">Metrics and counts come from simulations under the selected conditions.<br />They are not real match success rates.</p>{active && <button className="counter-button" onClick={() => start('counterexample')} disabled={!!busy}><GitBranch size={17} /><span>Find a counterexample<small>Search · Shrink · Replay</small></span><ArrowRight size={16} /></button>}</> : <div className="results-empty"><div className="empty-orbit">{busy ? <LoaderCircle className="spin" size={26} /> : <Crosshair size={26} />}</div><h3>{busy ? 'Testing each option' : 'Start with this scenario'}</h3><p>{busy ? `${progress.completed} / ${progress.total || '…'} conditions computed` : 'Choose a goal and run the simulation. Results change with positions and defensive responses.'}</p></div>}
          </aside>
        </div> : <section className="training-layout"><div className="panel training-board"><div className="panel-heading"><div><span className="panel-kicker">DECISION DRILL · 01</span><h2>If you were number {focus?.number}, what would you do?</h2></div><span className="soft-badge">Exploratory drill · Coach review pending</span></div><Pitch scenario={trainingScenario} /><div className="training-instructions"><Crosshair size={16} /><span>Read the positions of teammates and defenders. Explain your choice before viewing the simulation.</span></div>{counter?.found && <button className="text-button" onClick={() => { setTrainingVariant(!trainingVariant); setChoice(null); }}>{trainingVariant ? 'Return to the original scenario' : 'Try a small variation'}<RefreshCw size={14} /></button>}</div><div className="training-sidebar"><div className="panel training-question"><span className="panel-kicker">YOUR NEXT MOVE</span><h2>What is your next move?</h2><p>Consider support options, passing windows and the risk of losing possession.</p><div className="training-choices">{(Object.keys(ACTION_LABELS) as ActionKind[]).map((kind, index) => { const Icon = actionIcons[kind]; return <button key={kind} className={choice === kind ? 'chosen' : ''} onClick={() => setChoice(kind)}><span>{String.fromCharCode(65 + index)}</span><Icon size={17} />{ACTION_LABELS[kind]}{choice === kind && <Check size={15} />}</button>; })}</div>{choice && <div className="training-feedback" data-testid="training-feedback"><span className="tiny-tag">Model observations</span><h3>You chose: {ACTION_LABELS[choice]}</h3><p>{trainingVariant && counter?.found ? counter.changes.join('; ') : result?.all.find(item => item.plan.kind === choice)?.reason ?? 'This action was not included in the simulation. Add it to the comparison in the workbench.'}</p><p className="subtle">Use this simulated evidence for discussion. The drill has not been reviewed by a coach, so your choice is not graded as right or wrong.</p><button className="secondary" onClick={inspectTrainingChoice} disabled={!(trainingVariant && counter?.found) && !recommendationForAction(result, choice)}>{trainingVariant && counter?.found ? 'Compare both choices' : recommendationForAction(result, choice) ? 'View simulation evidence' : 'Action not simulated'}<ArrowRight size={14} /></button></div>}</div><div className="training-note"><BookOpen size={19} /><div><strong>Practice reading the situation.</strong><p>A top-down view helps discuss space and options. It cannot measure a player scanning the pitch or their actual field of view.</p></div></div></div></section>}

        <footer className="page-footer"><span>TOUCHLINE LAB <span className="footer-dot">·</span> Football Decision Lab</span><span>Interpretable local model <span className="footer-dot">·</span> For analysis and discussion</span></footer>
      </div>
    </main>

    {modelInfo && <div className="modal-backdrop" onClick={() => setModelInfo(false)}><section className="model-modal" role="dialog" aria-modal="true" aria-labelledby="model-title" onClick={event => event.stopPropagation()}><button className="modal-close icon-button" onClick={() => setModelInfo(false)} aria-label="Close explanation"><X size={19} /></button><span className="modal-symbol"><FlaskConical size={26} /></span><span className="panel-kicker">BEHIND THE SIMULATION</span><h2 id="model-title">Every suggestion should be testable.</h2><p>Compare different actions in the same situation under shared conditions. A numerical model computes movement, passes, interceptions and shooting space. Replays show those computed trajectories.</p><div className="model-facts"><div><Activity size={18} /><strong>Batch comparison</strong><p>Each plan faces three defensive response types under shared sampled conditions.</p></div><div><GitBranch size={18} /><strong>Find counterexamples</strong><p>fast-check searches for defensive position changes, shrinks the counterexample and reruns it to verify the result.</p></div><div><ShieldCheck size={18} /><strong>Model limits</strong><p>Geometry and rule-based heuristics, not yet validated by professional coaches. Trial counts are not real-world probabilities.</p></div></div><div className="model-data"><strong>Current data source</strong><p>{modified && 'The positions were edited manually, creating a hypothetical variation of the original source. '}{scenario.sourceLabel}. {scenario.source === 'synthetic' ? 'These are synthetic teaching positions, not footage from a real match.' : 'Positions come from an anonymous match. Roles and subsequent behavior are demo assumptions; player identities have not been recovered.'}</p>{scenario.sourceUrl && <a href={scenario.sourceUrl} target="_blank" rel="noreferrer">View public data source<ArrowUpRight size={13} /></a>}<p>This rule-based demo supports a limited set of local commands. The main AI workbench handles free-text scenarios and model-generated programs.</p></div><button className="primary" onClick={() => setModelInfo(false)}>Continue analysis<ArrowRight size={16} /></button></section></div>}
  </div>;
}
