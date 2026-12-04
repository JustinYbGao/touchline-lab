import { ArrowRight, ClipboardCheck, Download, Flag, ListChecks, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { assessmentSummary } from '../development';
import type { Development, PracticeSession, Repetition } from '../development';
import type { TrainingPlan } from '../contracts';
import { AssessmentFields, AssessmentLabels, AssessmentStats } from './DevelopmentReview';
import type { SourceJump } from './workflow';

const PHASES: Record<PracticeSession['phase'], string> = { baseline: 'Baseline', practice: 'Practice', transfer: 'Transfer' };

function blankRep(variation = 0, cue = ''): Repetition {
  return { id: crypto.randomUUID(), variation, cue, action: '', outcome: '', note: '', scan: 'unknown', decision: 'unknown', execution: 'unknown' };
}

function RepEditor({ session, original, busy, full, save, cancel }: {
  session: PracticeSession; original?: Repetition; busy: boolean; full: boolean;
  save: (rep: Repetition) => void; cancel: () => void;
}) {
  const [draft, setDraft] = useState(() => original ?? blankRep());
  const [error, setError] = useState('');
  const variation = session.practice.variations[draft.variation];

  return <form className="development-form development-rep-form" id="repetition-editor" tabIndex={-1} onSubmit={event => {
    event.preventDefault();
    const rep = { ...draft, cue: draft.cue.trim(), action: draft.action.trim(), outcome: draft.outcome.trim(), note: draft.note.trim() };
    if (!rep.cue || !rep.action || !rep.outcome) { setError('Enter the cue, action and outcome for this repetition.'); return; }
    save(rep);
    if (!original) setDraft(blankRep(draft.variation, rep.cue));
    setError('');
  }}>
    <div className="coach-card-heading"><ListChecks size={21} /><h2>{original ? 'Edit repetition' : 'Log a repetition'}</h2></div>
    <fieldset className="development-form-fields" disabled={busy || (full && !original)}>
      <label className="coach-field">Practice variation<select value={draft.variation} onChange={event => setDraft({ ...draft, variation: Number(event.target.value), cue: original ? draft.cue : '' })}>
        {session.practice.variations.map((item, index) => <option value={index} key={index}>{item.title}</option>)}
      </select></label>
      {variation && <details className="coach-disclosure"><summary>Variation instructions</summary><dl className="development-moment-fields development-detail development-variation">
        <div><dt>Change the setup</dt><dd>{variation.change}</dd></div>
        <div><dt>Ask the player</dt><dd>{variation.playerQuestion}</dd></div>
        <div><dt>Watch for</dt><dd>{variation.coachObservation}</dd></div>
      </dl></details>}
      <label className="coach-field">Observed cue<input type="text" required maxLength={4000} placeholder="What did the opponent or support player do?" value={draft.cue} onChange={event => setDraft({ ...draft, cue: event.target.value })} /></label>
      <AssessmentFields values={draft} onChange={patch => setDraft({ ...draft, ...patch })} />
      <div className="development-form-grid">
        <label className="coach-field">Chosen action<input type="text" required maxLength={4000} value={draft.action} onChange={event => setDraft({ ...draft, action: event.target.value })} /></label>
        <label className="coach-field">Observed outcome<input type="text" required maxLength={4000} value={draft.outcome} onChange={event => setDraft({ ...draft, outcome: event.target.value })} /></label>
      </div>
      <label className="coach-field">Rep notes<textarea maxLength={4000} rows={2} placeholder="Optional" value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
      {error && <p className="development-field-error" role="alert">{error}</p>}
      <div className="coach-actions development-actions">
        <button type="submit" className="coach-button coach-primary"><ClipboardCheck size={17} />{original ? 'Save changes' : 'Save repetition'}</button>
        {original && <button type="button" className="coach-button coach-quiet" onClick={cancel}>Cancel edit</button>}
      </div>
    </fieldset>
    {full && !original && <p className="coach-muted development-help">The repetition limit has been reached. You can update existing reps or export the log.</p>}
  </form>;
}

function Repetitions({ session, busy, sourceJump, total, save, remove }: {
  session: PracticeSession; busy: boolean; sourceJump?: SourceJump; total: number;
  save: (rep: Repetition) => void; remove: (id: string) => void;
}) {
  const [editing, setEditing] = useState<string>();
  const original = session.reps.find(rep => rep.id === editing);
  const byCue = new Map<string, { cue: string; reps: Repetition[] }>();
  for (const rep of session.reps) {
    const key = rep.cue.trim().toLowerCase();
    const group = byCue.get(key) ?? { cue: rep.cue, reps: [] };
    group.reps.push(rep);
    byCue.set(key, group);
  }

  useEffect(() => {
    if (editing) {
      const editor = document.getElementById('repetition-editor');
      editor?.scrollIntoView({ block: 'start' });
      editor?.focus({ preventScroll: true });
    }
  }, [editing]);

  useEffect(() => {
    if (sourceJump?.id == null) return;
    const card = document.getElementById(`rep-${sourceJump.id}`);
    card?.scrollIntoView({ block: 'start' });
    card?.focus({ preventScroll: true });
  }, [sourceJump]);

  return <>
    <div className="development-session-grid">
      <section className="coach-card">
        <RepEditor key={original?.id ?? 'new'} session={session} busy={busy} full={session.reps.length >= 200 || total >= 1000}
          original={original} cancel={() => setEditing(undefined)} save={rep => { save(rep); if (editing) setEditing(undefined); }} />
      </section>
      <section className="coach-card development-session-summary" aria-label="Session metrics">
        <div className="coach-card-heading"><Flag size={20} /><h2>{session.label}</h2></div>
        <p className="development-session-subtitle">{PHASES[session.phase]} · {session.practice.title}</p>
        <details className="coach-disclosure"><summary>Practice objective</summary><p>{session.practice.objective}</p></details>
        <p className="coach-muted development-help">{session.reps.length} recorded {session.reps.length === 1 ? 'repetition' : 'repetitions'}</p>
        <AssessmentStats values={assessmentSummary(session.reps)} />
        {byCue.size > 0 && <details className="coach-disclosure">
          <summary>Assessments by observed cue</summary>
          <ul className="development-cue-stats">{Array.from(byCue.values(), ({ cue, reps }) => <li key={cue}>
            <h3>{cue}</h3><p className="coach-muted">{reps.length} {reps.length === 1 ? 'repetition' : 'repetitions'}</p>
            <AssessmentStats values={assessmentSummary(reps)} />
          </li>)}</ul>
        </details>}
      </section>
    </div>
    <section className="coach-card">
      <div className="coach-card-heading"><ClipboardCheck size={21} /><h2>Recorded repetitions</h2></div>
      {session.reps.length === 0 ? <p className="coach-muted">Save a repetition to start the field record.</p> : <div className="development-moment-list">
        {session.reps.map((rep, index) => <article key={rep.id} id={`rep-${rep.id}`} tabIndex={-1}
          className={`development-moment${sourceJump?.id === rep.id ? ' is-highlighted' : ''}`}>
          <div className="development-moment-meta"><span>Rep {index + 1}</span><span>{session.practice.variations[rep.variation]?.title}</span></div>
          <h3>{rep.cue}</h3>
          <dl className="development-moment-fields development-detail">
            <div><dt>Action</dt><dd>{rep.action}</dd></div><div><dt>Outcome</dt><dd>{rep.outcome}</dd></div>
            {rep.note && <div><dt>Notes</dt><dd>{rep.note}</dd></div>}
          </dl>
          <AssessmentLabels values={rep} />
          <div className="coach-actions development-actions">
            <button type="button" className="coach-button coach-quiet" disabled={busy} onClick={() => setEditing(rep.id)}>Edit repetition</button>
            <button type="button" className="coach-button coach-quiet development-remove" disabled={busy} onClick={() => remove(rep.id)}>Delete repetition</button>
          </div>
        </article>)}
      </div>}
    </section>
  </>;
}

export function SessionLog({ development, practice, sourceJump, busy, start, save, remove, exportCsv, openReview }: {
  development: Development; practice?: TrainingPlan; sourceJump?: SourceJump; busy: boolean;
  start: (label: string, phase: PracticeSession['phase']) => void;
  save: (sessionId: string, rep: Repetition) => void; remove: (sessionId: string, repId: string) => void;
  exportCsv: () => void; openReview: () => void;
}) {
  const cited = development.sessions.find(session => session.reps.some(rep => rep.id === sourceJump?.id));
  const [selectedId, setSelectedId] = useState(cited?.id ?? '');
  const [label, setLabel] = useState('');
  const [phase, setPhase] = useState<PracticeSession['phase']>('practice');
  const session = development.sessions.find(item => item.id === selectedId) ?? development.sessions.at(-1);
  const total = development.sessions.reduce((count, item) => count + item.reps.length, 0);

  useEffect(() => { if (cited) setSelectedId(cited.id); }, [sourceJump]);

  return <div className="coach-stack development-page">
    <div className="development-session-grid">
      <section className="coach-card">
        <div className="coach-card-heading"><Flag size={20} /><h2>Start a field session</h2></div>
        {practice ? <form className="development-form" onSubmit={event => {
          event.preventDefault(); start(label, phase); setLabel(''); setSelectedId('');
        }}>
          <p>Use the current practice, <strong>{practice.title}</strong>. The session keeps a copy of this setup.</p>
          <fieldset className="development-form-fields" disabled={busy || development.sessions.length >= 50}>
            <div className="development-form-grid">
              <label className="coach-field">Session name<input type="text" maxLength={300} placeholder={practice.title} value={label} onChange={event => setLabel(event.target.value)} /></label>
              <label className="coach-field">Phase<select value={phase} onChange={event => setPhase(event.target.value as PracticeSession['phase'])}>
                {Object.entries(PHASES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select></label>
            </div>
            <button type="submit" className="coach-button coach-primary coach-fit"><Plus size={17} /> Start session</button>
          </fieldset>
          {development.sessions.length >= 50 && <p className="coach-muted">This case has reached its session limit.</p>}
        </form> : <>
          <p className="coach-muted">Generate a practice for the current situation to start a field session.</p>
          <div className="coach-actions"><a className="coach-button coach-quiet" href="#training">Go to training <ArrowRight size={17} /></a></div>
        </>}
      </section>
      <section className="coach-card">
        <div className="coach-card-heading"><ClipboardCheck size={20} /><h2>Session history</h2></div>
        {session ? <label className="coach-field">View a session<select value={session.id} onChange={event => setSelectedId(event.target.value)}>
          {[...development.sessions].reverse().map(item => <option value={item.id} key={item.id}>{item.label} · {new Date(item.createdAt).toLocaleDateString('en')}</option>)}
        </select></label> : <p className="coach-muted">Sessions will appear here after you start one.</p>}
        <div className="coach-actions development-actions">
          <button className="coach-button coach-quiet" type="button" disabled={!total} onClick={exportCsv}><Download size={17} /> Export repetitions CSV</button>
          <button className="coach-button coach-quiet" type="button" onClick={openReview}>Review development <ArrowRight size={17} /></button>
        </div>
      </section>
    </div>
    {session && <Repetitions key={session.id} session={session} sourceJump={sourceJump} busy={busy} total={total}
      save={rep => save(session.id, rep)} remove={id => remove(session.id, id)} />}
  </div>;
}
