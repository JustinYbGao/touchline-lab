import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Flag, Printer, SlidersHorizontal, Sparkles, Timer, Users } from 'lucide-react';
import Pitch from '../../components/Pitch';
import { ENGINE_VERSION } from '../contracts';
import type { CaseRevision, CoachAnalysis, TrainingResources } from '../contracts';
import { CoachNotes } from './Brief';
import { EmptyView, EvidenceLinks, ModelReceipt, TextList } from './shared';
import type { OpenEvidence } from './shared';
import { trainingScene } from './workflow';
import { PitchStage } from './FootballVisuals';
import './practice.css';

const GROUPS = { attack: 'Attack', defence: 'Defence', neutral: 'Neutral', goalkeeper: 'Goalkeeper' };
const CHECKLIST = { observation: 'Observation', decision: 'Decision', execution: 'Execution' };
const FIELDS = [
  { key: 'outfieldPlayers', label: 'Outfield players', min: 2, max: 20 },
  { key: 'goalkeepers', label: 'Goalkeepers', min: 0, max: 2 },
  { key: 'minutes', label: 'Minutes', min: 5, max: 90 },
] as const;

function sameResources(a: TrainingResources, b: TrainingResources) {
  return a.outfieldPlayers === b.outfieldPlayers && a.goalkeepers === b.goalkeepers && a.minutes === b.minutes && a.area === b.area;
}

export function Training({ revision, resources, analysis, busy, canGenerate, onResources, generate, notes, open }: {
  revision: CaseRevision; resources: TrainingResources; analysis?: CoachAnalysis; busy: boolean; canGenerate: boolean;
  onResources: (resources: TrainingResources) => void; generate: (resources: TrainingResources) => void;
  notes: (patch: { coachNote: string } | { reviewed: boolean }) => void; open: OpenEvidence;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [activeBlock, setActiveBlock] = useState(0);
  const [resourcesOpen, setResourcesOpen] = useState(() => !revision.training || revision.training.engineVersion !== ENGINE_VERSION || !sameResources(revision.training.resources, resources));
  const [draft, setDraft] = useState({ outfieldPlayers: String(resources.outfieldPlayers), goalkeepers: String(resources.goalkeepers), minutes: String(resources.minutes), area: resources.area });
  const input = { outfieldPlayers: Number(draft.outfieldPlayers), goalkeepers: Number(draft.goalkeepers), minutes: Number(draft.minutes), area: draft.area.trim() };
  const validInput = !!input.area && FIELDS.every(({ key, min, max }) => draft[key] !== '' && Number.isInteger(input[key]) && input[key] >= min && input[key] <= max);
  const changed = validInput && !sameResources(input, resources);
  const artifact = revision.training;
  const stale = !!artifact && (artifact.engineVersion !== ENGINE_VERSION || !validInput || !sameResources(artifact.resources, input));
  const practice = !stale ? artifact?.value : undefined;
  const evidence = analysis?.evidence ?? (revision.evidence?.engineVersion === ENGINE_VERSION ? revision.evidence.evidence : []);
  const selectedBlock = Math.min(activeBlock, (practice?.blocks.length ?? 1) - 1);
  const printDetails = useRef<HTMLDetailsElement[] | null>(null);

  // Print the complete plan, including phases and reference material folded on screen.
  function preparePrint() {
    if (printDetails.current !== null) return;
    printDetails.current = Array.from(root.current?.querySelectorAll<HTMLDetailsElement>('details:not([open])') ?? []);
    printDetails.current.forEach(item => { item.open = true; });
  }
  function restorePrint() {
    printDetails.current?.forEach(item => { item.open = false; });
    printDetails.current = null;
  }
  useEffect(() => {
    window.addEventListener('beforeprint', preparePrint);
    window.addEventListener('afterprint', restorePrint);
    return () => { window.removeEventListener('beforeprint', preparePrint); window.removeEventListener('afterprint', restorePrint); };
  }, []);

  function saveResources() {
    if (changed) onResources(input);
  }

  return <div className="coach-stack practice-workspace" ref={root}>
    {canGenerate && <p className="workflow-training-hint">{practice ? 'Choose a phase in the session plan. Use its coach cues on the pitch, then log what the player does.' : 'Set your group size, time and pitch area, then generate your training plan.'}</p>}
    <details className="coach-card coach-resource-form coach-fold" open={resourcesOpen} onToggle={event => setResourcesOpen(event.currentTarget.open)}>
      <summary><SlidersHorizontal size={17} /><strong>Session setup</strong>
        <span className="practice-resource-summary">{draft.outfieldPlayers} outfield · {draft.goalkeepers} GK · {draft.minutes} min</span><ChevronDown size={16} className="fold-chevron" />
      </summary>
      <form onSubmit={event => { event.preventDefault(); if (validInput) generate(input); }}>
        <div className="coach-field-grid">
          {FIELDS.map(({ key, label, min, max }) => <div className="coach-field" key={key}>
            <label htmlFor={`training-${key}`}>{label}</label>
            <input id={`training-${key}`} type="number" min={min} max={max} step={1} required value={draft[key]}
              onChange={event => setDraft({ ...draft, [key]: event.target.value })} onBlur={saveResources} disabled={busy}/>
          </div>)}
          <div className="coach-field">
            <label htmlFor="training-area">Area available</label>
            <input id="training-area" type="text" maxLength={400} required value={draft.area}
              onChange={event => setDraft({ ...draft, area: event.target.value })} onBlur={saveResources} disabled={busy}/>
          </div>
        </div>
        {!practice && <div className="coach-actions"><button className="coach-button coach-primary" type="submit" disabled={busy || !canGenerate || !validInput}>
          <Sparkles size={17} /> {stale ? 'Update practice' : 'Generate practice'}
        </button></div>}
      </form>
    </details>
    {!canGenerate && <EmptyView title="Test this version first" detail="Confirm the situation before building a practice."
      next={{ view: 'scenario', label: 'Review the situation' }} />}
    {stale && <p className="coach-notice coach-warning" role="status">Setup changed. Update the practice to use these resources and the current engine.</p>}
    {!practice && canGenerate && !stale && <EmptyView title="Turn the decision into a practice"
      detail="Set your resources above. AI will build a session from the brief and replay evidence." />}
    {practice && artifact && <>
      <article className="coach-practice-card" aria-label="Practice card">
        <header className="practice-heading">
          <div><p className="coach-kicker">Your practice</p><h2>{practice.title}</h2></div>
          <div className="practice-tools">
            <button className="coach-button coach-quiet" type="button" onClick={() => {
              preparePrint();
              try { window.print(); } finally { restorePrint(); }
            }} aria-label="Print or save PDF" title="Print or save PDF"><Printer size={18} /></button>
            <a className="coach-button coach-primary" href="#session">Log this training session <ArrowRight size={17} /></a>
          </div>
        </header>
        <div className="practice-overview">
          <section className="coach-card practice-board">
            <div className="coach-card-heading coach-between"><h3>On the pitch</h3><span className="practice-lineup"><Users size={15} />
              {practice.setup.players.filter(player => player.group === 'attack').length} attack · {practice.setup.players.filter(player => player.group === 'defence').length} defence
              {practice.setup.players.some(player => player.group === 'neutral') && ` · ${practice.setup.players.filter(player => player.group === 'neutral').length} neutral`}
              {practice.setup.players.some(player => player.group === 'goalkeeper') && ` · ${practice.setup.players.filter(player => player.group === 'goalkeeper').length} GK`}
            </span></div>
            <PitchStage training><Pitch scenario={trainingScene(revision.session.scene, practice.setup)} compact paths={false} framing="players" /></PitchStage>
            <div className="practice-board-footer"><span><Flag size={14} />{artifact.resources.area}</span><span>Setup · not a replay</span></div>
            <details className="coach-disclosure practice-setup-details"><summary>Area, equipment & roles</summary>
              <p>{practice.setup.area}</p>
              <div className="practice-setup-columns"><div><h3>Equipment</h3><TextList items={practice.setup.equipment} empty="No additional equipment listed." /></div>
                <div><h3>Roles</h3><ul className="coach-list">{practice.setup.players.map(player => <li key={player.playerId}>
                  <strong>#{revision.session.scene.players.find(item => item.id === player.playerId)?.number ?? player.playerId}</strong> · {GROUPS[player.group]} · {player.role}
                </li>)}</ul></div>
              </div>
            </details>
          </section>
          <section className="coach-card practice-schedule">
            <div className="coach-card-heading coach-between"><h3>Session plan</h3><span className="practice-duration"><Timer size={15} />{practice.blocks.reduce((sum, block) => sum + block.minutes, 0)} min</span></div>
            <ol>{practice.blocks.map((block, index) => <li key={index}>
              <button type="button" aria-pressed={selectedBlock === index} aria-controls={`practice-phase-${index}`} onClick={() => setActiveBlock(index)}>
                <span className="practice-phase-number">{String(index + 1).padStart(2, '0')}</span>
                <span><strong>{block.title}</strong><small>{block.minutes} minutes</small></span>
                <ArrowRight size={15} />
              </button>
            </li>)}</ol>
          {practice.blocks.map((block, index) => <section key={index} id={`practice-phase-${index}`} className="practice-phase" hidden={selectedBlock !== index} aria-label={`Phase ${index + 1}`}>
            <div className="practice-phase-heading"><div><p className="coach-kicker">Phase {String(index + 1).padStart(2, '0')} · {block.minutes} minutes</p><h3>{block.title}</h3></div></div>
            <div className="practice-cues"><span className="practice-cue-label">Coach cues</span><ul>{block.coachCues.map((cue, cueIndex) => <li key={cueIndex}><Check size={16} />{cue}</li>)}</ul></div>
            <details className="coach-disclosure" open><summary>Run this phase <span className="coach-muted">· {block.instructions.length} instructions</span></summary>
              <p>{block.organization}</p><TextList items={block.instructions} />
              <dl className="coach-brief-tradeoffs"><dt>End the round</dt><dd>{block.endCondition}</dd><dt>Reset</dt><dd>{block.reset}</dd></dl>
            </details>
          </section>)}
            <p className="practice-provenance"><Sparkles size={14} /> AI draft · validate on the pitch</p>
          </section>
        </div>
        <section className="coach-card practice-reference">
          <p className="coach-kicker">Coach reference</p>
          <details className="coach-disclosure"><summary>Practice objective</summary><p>{practice.objective}</p>
            <p className="coach-muted">Adapted from the match situation. Simulation results do not measure this drill.</p>
          </details>
          <details className="coach-disclosure"><summary>Defender variations <span className="coach-count">{practice.variations.length}</span></summary>
            <div className="coach-variation-grid">{practice.variations.map((variation, index) => <div key={index}>
              <h3>{variation.title}</h3><p>{variation.change}</p>
              <dl className="coach-brief-tradeoffs"><dt>Ask the player</dt><dd>{variation.playerQuestion}</dd><dt>Watch for</dt><dd>{variation.coachObservation}</dd></dl>
              <EvidenceLinks ids={variation.evidenceIds} items={evidence} open={open} />
            </div>)}</div>
          </details>
          <details className="coach-disclosure coach-practice-observations"><summary>Observation checklist <span className="coach-count">{practice.observations.length}</span></summary>
            <ul>{practice.observations.map((item, index) => <li key={index}><strong>{CHECKLIST[item.category]}</strong> {item.prompt}</li>)}</ul>
          </details>
        </section>
      </article>
      <CoachNotes id="training" note={artifact.coachNote ?? ''} reviewed={artifact.reviewed ?? false} disabled={busy}
        setNote={coachNote => notes({ coachNote })} setReviewed={reviewed => notes({ reviewed })} />
      <ModelReceipt meta={artifact.meta} />
    </>}
  </div>;
}
