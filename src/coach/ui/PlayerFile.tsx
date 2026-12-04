import { BookOpen, ChevronDown, ClipboardList, Film, GitBranch, Plus, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { assessmentSummary, emptyDevelopment } from '../development';
import type { Development, MomentInput, ObservedMoment } from '../development';
import { AssessmentFields, AssessmentLabels, AssessmentStats, DevelopmentReviewPanel } from './DevelopmentReview';
import { MOMENT_SOURCE_LABELS } from './workflow';
import type { SourceJump } from './workflow';
import { PlayerKit } from './FootballVisuals';

const BLANK_MOMENT: MomentInput = {
  title: '', source: 'unverified', sourceLabel: '', startSeconds: null, endSeconds: null, quote: '', cue: '', action: '', outcome: '',
  scan: 'unknown', decision: 'unknown', execution: 'unknown',
};

export type ReconstructionQuestion = { momentId: string; messages: string[]; reply: string };

function timeLabel(seconds: number | null): string {
  if (seconds === null) return '';
  const rounded = Math.round(seconds * 1000) / 1000;
  const minutes = Math.floor(rounded / 60);
  const remainder = Number((rounded - minutes * 60).toFixed(3));
  return `${minutes}:${remainder < 10 ? '0' : ''}${remainder}`;
}

function parseTime(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  if (!/^\d+(?::[0-5]\d){0,2}(?:\.\d{1,3})?$/.test(text)) return NaN;
  return text.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

function MomentEditor({ moment, busy, onSave, onCancel }: {
  moment: MomentInput; busy: boolean; onSave: (value: MomentInput, confirm: boolean) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(moment);
  const [start, setStart] = useState(() => timeLabel(moment.startSeconds));
  const [end, setEnd] = useState(() => timeLabel(moment.endSeconds));
  const [error, setError] = useState('');
  const alreadyConfirmed = 'status' in moment && moment.status === 'confirmed';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startSeconds = start === timeLabel(moment.startSeconds) ? moment.startSeconds : parseTime(start);
    const endSeconds = end === timeLabel(moment.endSeconds) ? moment.endSeconds : parseTime(end);
    const values = { ...draft, title: draft.title.trim(), sourceLabel: draft.sourceLabel.trim(), quote: draft.quote.trim(),
      cue: draft.cue.trim(), action: draft.action.trim(), outcome: draft.outcome.trim(), startSeconds, endSeconds };
    if ([values.title, values.sourceLabel, values.quote, values.cue, values.action, values.outcome].some(value => !value)) {
      setError('Enter a title, source label, note excerpt, cue, action and outcome.');
      return;
    }
    if ((startSeconds !== null && !(startSeconds >= 0 && startSeconds <= 86400))
      || (endSeconds !== null && !(startSeconds !== null && endSeconds >= startSeconds && endSeconds <= 86400))) {
      setError('Use seconds or a time such as 12:14. End time must follow the start time.');
      return;
    }
    const confirm = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'confirm';
    onSave(values, confirm);
  }

  return <form className="development-form" onSubmit={submit}>
    <fieldset disabled={busy} className="development-form-fields">
      <label className="coach-field">Moment title<input type="text" required maxLength={4000} autoFocus value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
      <div className="development-form-grid">
        <label className="coach-field">Source<select value={draft.source} onChange={event => setDraft({ ...draft, source: event.target.value as MomentInput['source'] })}>
          {Object.entries(MOMENT_SOURCE_LABELS).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>
        <label className="coach-field">Source label<input type="text" required maxLength={4000} placeholder="U18 v Northside · second half" value={draft.sourceLabel} onChange={event => setDraft({ ...draft, sourceLabel: event.target.value })} /></label>
        <label className="coach-field">Start time<input type="text" maxLength={16} placeholder="12:14" value={start} onChange={event => setStart(event.target.value)} /></label>
        <label className="coach-field">End time<input type="text" maxLength={16} placeholder="Optional" value={end} onChange={event => setEnd(event.target.value)} /></label>
      </div>
      <label className="coach-field">Note excerpt<textarea required maxLength={4000} rows={2} value={draft.quote} onChange={event => setDraft({ ...draft, quote: event.target.value })} /></label>
      <div className="development-moment-fields">
        <label className="coach-field">Visible cue<textarea required maxLength={4000} rows={2} value={draft.cue} onChange={event => setDraft({ ...draft, cue: event.target.value })} /></label>
        <label className="coach-field">Chosen action<textarea required maxLength={4000} rows={2} value={draft.action} onChange={event => setDraft({ ...draft, action: event.target.value })} /></label>
        <label className="coach-field">Observed outcome<textarea required maxLength={4000} rows={2} value={draft.outcome} onChange={event => setDraft({ ...draft, outcome: event.target.value })} /></label>
      </div>
      <AssessmentFields values={draft} onChange={patch => setDraft({ ...draft, ...patch })} />
      {error && <p className="development-field-error" role="alert">{error}</p>}
      <div className="coach-actions development-actions">
        <button type="submit" className={`coach-button ${alreadyConfirmed ? 'coach-primary' : 'coach-quiet'}`}>{alreadyConfirmed ? 'Save changes' : 'Save draft'}</button>
        {!alreadyConfirmed && <button type="submit" value="confirm" className="coach-button coach-primary">Confirm moment</button>}
        <button type="button" className="coach-button coach-quiet" onClick={onCancel}>Cancel edit</button>
      </div>
    </fieldset>
  </form>;
}

export function PlayerFile({ development, shirtNumber, busy, savedExample, file, fileName, sourceJump, question, onAttach, editProfile, extract, addExample,
  save, remove, generateReview, openSource, test, openRevision, editReply, dismissQuestion }: {
  development: Development; shirtNumber?: number; busy: boolean; savedExample: boolean; file?: File; fileName?: string;
  sourceJump?: SourceJump; question?: ReconstructionQuestion;
  onAttach: (file?: File) => void; editProfile: (patch: Partial<Pick<Development, 'player' | 'target' | 'notes'>>) => void;
  extract: () => void; addExample: () => void; save: (value: MomentInput, original?: ObservedMoment, confirm?: boolean) => void;
  remove: (id: string) => void; generateReview: () => void; openSource: (id: string) => void;
  test: (id: string, details?: string) => void; openRevision: (id: string) => void;
  editReply: (text: string) => void; dismissQuestion: () => void;
}) {
  const [filter, setFilter] = useState<MomentInput['source'] | 'all'>('all');
  const [status, setStatus] = useState<ObservedMoment['status'] | 'all'>('all');
  const [editing, setEditing] = useState<string | null>();
  const [ignoredJump, setIgnoredJump] = useState<SourceJump>();
  const [profile, setProfile] = useState<Partial<Pick<Development, 'player' | 'target'>>>({});
  const [videoUrl, setVideoUrl] = useState('');
  const [videoStatus, setVideoStatus] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const confirmed = development.moments.filter(moment => moment.status === 'confirmed');
  const defaultProfile = emptyDevelopment();
  const canLoadExample = savedExample && !development.moments.length && !development.sessions.length && !development.notes.trim()
    && development.player === defaultProfile.player && development.target === defaultProfile.target;
  const highlighted = ignoredJump !== sourceJump ? sourceJump?.id : undefined;
  const moments = development.moments.filter(moment => moment.id === highlighted || moment.id === editing || moment.id === question?.momentId
    || ((filter === 'all' || moment.source === filter) && (status === 'all' || moment.status === status)));

  useEffect(() => {
    if (!file) { setVideoUrl(''); return; }
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!sourceJump) return;
    const target = document.getElementById(sourceJump.id === null ? 'development-review' : `moment-${sourceJump.id}`);
    target?.scrollIntoView({ block: 'start' });
    target?.focus({ preventScroll: true });
  }, [sourceJump]);

  function seek(seconds: number) {
    const player = video.current;
    player?.scrollIntoView({ block: 'nearest' });
    if (!player || player.readyState === 0) {
      setVideoStatus('Wait for the video to load before seeking.');
      return;
    }
    if (Number.isFinite(player.duration) && seconds > player.duration) {
      setVideoStatus('This timestamp falls beyond the end of the attached video.');
    } else {
      player.currentTime = seconds;
      setVideoStatus('');
    }
  }

  function saveProfile(field: 'player' | 'target') {
    const text = profile[field]?.trim();
    if (text && text !== development[field]) editProfile({ [field]: text });
    setProfile(previous => ({ ...previous, [field]: undefined }));
  }

  return <div className="coach-stack development-page">
    {development.moments.length > 0 && <div className="development-player-banner">
      <PlayerKit number={shirtNumber} />
      <div className="football-player-identity"><p className="coach-kicker"><span className="football-status-dot" /> Player development</p><h2>{development.player}</h2><p>{development.target}</p></div>
      <dl className="football-player-stats">
        <div><dt>Confirmed moments</dt><dd>{String(confirmed.length).padStart(2, '0')}</dd></div>
        <div><dt>Field sessions</dt><dd>{String(development.sessions.length).padStart(2, '0')}</dd></div>
      </dl>
    </div>}
    <details className="coach-card coach-fold development-inputs" open={!development.moments.length}>
      <summary><BookOpen size={18} /><strong>Notes & video</strong><span className="coach-muted">Add or edit observations</span><ChevronDown className="fold-chevron" size={16} /></summary>
    <div className="development-player-grid">
      <section className="coach-card development-notebook">
        <div className="coach-card-heading"><BookOpen size={21} /><h2>Observation notebook</h2></div>
        <div className="development-form-grid">
          <label className="coach-field">Player name<input type="text" maxLength={300} value={profile.player ?? development.player} disabled={busy}
            onChange={event => setProfile(previous => ({ ...previous, player: event.target.value }))} onBlur={() => saveProfile('player')} /></label>
          <label className="coach-field">Development target<textarea rows={2} maxLength={300} value={profile.target ?? development.target} disabled={busy}
            onChange={event => setProfile(previous => ({ ...previous, target: event.target.value }))} onBlur={() => saveProfile('target')} /></label>
        </div>
        <label className="coach-field">Coach notes<textarea maxLength={12000} rows={6} value={development.notes} disabled={busy}
          placeholder={'Match vs Northside · 12:14\nThe defender showed #7 down the line. #9 was free inside. #7 cut in and the shot was blocked. I could not see whether she scanned.'}
          onChange={event => editProfile({ notes: event.target.value })} /></label>
        <div className="coach-actions development-actions">
          <button className="coach-button coach-primary" type="button" disabled={busy || development.notes.trim().length < 30 || development.moments.length >= 200} onClick={extract}><Sparkles size={17} /> Extract draft moments</button>
          {canLoadExample && <button className="coach-button coach-quiet" type="button" disabled={busy} onClick={addExample}>Load illustrative notebook</button>}
        </div>
        <p className="coach-muted development-help">Include the source, time and what happened. At least 30 characters.</p>
      </section>
      <section className="coach-card development-video">
        <div className="coach-card-heading"><Film size={21} /><h2>Local video</h2></div>
        {file && videoUrl ? <>
          <video ref={video} src={videoUrl} controls playsInline preload="metadata" aria-label="Attached match or training video"
            onError={() => setVideoStatus('This browser could not play the selected file.')} />
          <p className="development-video-name">{file.name}</p>
        </> : <p className="coach-muted">{fileName ? `Reattach ${fileName} to use video again.` : 'Attach an optional clip to seek from moment timestamps.'}</p>}
        {videoStatus && <p className="development-field-error" role="status">{videoStatus}</p>}
        <input ref={videoInput} type="file" accept="video/*" hidden onChange={event => {
          const selected = event.target.files?.[0];
          if (selected) { setVideoStatus(''); onAttach(selected); }
          event.target.value = '';
        }} />
        <div className="coach-actions development-actions">
          <button className="coach-button coach-quiet" type="button" onClick={() => videoInput.current?.click()}>{file ? 'Change video' : fileName ? 'Reattach video' : 'Attach video'}</button>
          {fileName && <button className="coach-button coach-quiet" type="button" onClick={() => { setVideoStatus(''); onAttach(); }}>Remove video</button>}
        </div>
        <p className="coach-muted development-help">The clip stays on this device. Use elapsed time from the start of the file.</p>
      </section>
    </div>
    </details>

    <DevelopmentReviewPanel development={development} busy={busy || !development.player.trim() || !development.target.trim()} generate={generateReview} openSource={openSource} />

    <section className="coach-card development-evidence" aria-labelledby="observed-moments">
      <div className="development-section-heading">
        <div className="coach-card-heading"><ClipboardList size={21} /><h2 id="observed-moments">Observed moments</h2></div>
        <button className="coach-button coach-quiet" type="button" disabled={busy || development.moments.length >= 200 || editing !== undefined}
          onClick={() => setEditing(null)}><Plus size={17} /> Add moment</button>
      </div>
      <p className="coach-muted">{confirmed.length} confirmed · {development.moments.length - confirmed.length} drafts{(filter !== 'all' || status !== 'all') && ` · ${moments.length} shown`}</p>
      {confirmed.length > 0 && <details className="coach-disclosure development-source-totals">
        <summary>Confirmed assessments by source</summary>
        <div className="development-source-grid">{Object.entries(MOMENT_SOURCE_LABELS).map(([source, label]) => {
          const counts = assessmentSummary(confirmed.filter(moment => moment.source === source));
          return <div key={source}><h3>{label} · {counts.total}</h3><AssessmentStats values={counts} /></div>;
        })}</div>
      </details>}
      {editing === null && <article className="development-moment"><h3>Add a moment manually</h3>
        <MomentEditor moment={BLANK_MOMENT} busy={busy} onCancel={() => setEditing(undefined)} onSave={(value, confirm) => {
          save(value, undefined, confirm); setFilter('all'); setStatus('all'); setEditing(undefined);
        }} />
      </article>}
      {development.moments.length > 0 && <div className="development-filters">
        <label className="coach-field">Source filter<select value={filter} onChange={event => { setFilter(event.target.value as typeof filter); setIgnoredJump(sourceJump); }}>
          <option value="all">All sources</option>{Object.entries(MOMENT_SOURCE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label className="coach-field">Status filter<select value={status} onChange={event => { setStatus(event.target.value as typeof status); setIgnoredJump(sourceJump); }}>
          <option value="all">All statuses</option><option value="draft">Drafts</option><option value="confirmed">Confirmed</option>
        </select></label>
      </div>}
      {!moments.length && editing !== null && <p className="coach-muted development-help">{development.moments.length ? 'No moments match these filters.' : 'Add a moment manually or extract drafts from your notes.'}</p>}
      <div className="development-moment-list">{moments.map(moment => <article key={moment.id} id={`moment-${moment.id}`} tabIndex={-1}
        className={`development-moment${highlighted === moment.id ? ' is-highlighted' : ''}`}>
        <div className="development-moment-header">
          <div><div className="development-moment-meta"><span className={`development-source is-${moment.source}`}>{MOMENT_SOURCE_LABELS[moment.source]}</span>
            <span>{moment.status === 'confirmed' ? 'Confirmed' : 'Draft'}</span></div><h3>{moment.title}</h3></div>
          <div className="development-moment-quick-actions">{moment.startSeconds !== null && (file && videoUrl
            ? <button className="coach-button coach-quiet development-timestamp" type="button" onClick={() => moment.startSeconds !== null && seek(moment.startSeconds)}
              aria-label={`Seek video to ${timeLabel(moment.startSeconds)}`}><Film size={15} />{timeLabel(moment.startSeconds)}</button>
            : <span className="development-timestamp">{timeLabel(moment.startSeconds)}{moment.endSeconds !== null && `–${timeLabel(moment.endSeconds)}`}</span>)}
          {moment.status === 'confirmed' && <button className="coach-button coach-primary" type="button" disabled={busy || question?.momentId === moment.id || !development.player.trim() || !development.target.trim()}
            onClick={() => moment.revisionId ? openRevision(moment.revisionId) : test(moment.id)}><GitBranch size={16} />{moment.revisionId ? 'Open situation' : 'Test this moment'}</button>}</div>
        </div>
        <details className="coach-disclosure development-moment-content" open={moment.status === 'draft' || highlighted === moment.id || editing === moment.id || question?.momentId === moment.id}>
        <summary>Review moment <span className="coach-muted">& actions</span></summary>
        {editing === moment.id ? <MomentEditor moment={moment} busy={busy} onCancel={() => setEditing(undefined)} onSave={(value, confirm) => {
          save(value, moment, confirm); setEditing(undefined);
        }} /> : <>
          <p className="coach-muted development-moment-source">{moment.sourceLabel}</p>
          <blockquote>{moment.quote}</blockquote>
          <dl className="development-moment-fields development-detail">
            <div><dt>Cue</dt><dd>{moment.cue}</dd></div><div><dt>Action</dt><dd>{moment.action}</dd></div><div><dt>Outcome</dt><dd>{moment.outcome}</dd></div>
          </dl>
          <AssessmentLabels values={moment} />
          <div className="coach-actions development-actions">
            {moment.status === 'confirmed' ? moment.revisionId && <button className="coach-button coach-quiet" type="button" disabled={busy || question?.momentId === moment.id || !development.player.trim() || !development.target.trim()}
                onClick={() => test(moment.id)}><GitBranch size={17} /> Rebuild from this observation</button>
              : <button className="coach-button coach-primary" type="button" disabled={busy} onClick={() => save(moment, moment, true)}>Confirm moment</button>}
            <button className="coach-button coach-quiet" type="button" disabled={busy || editing !== undefined} onClick={() => setEditing(moment.id)}>Edit moment</button>
            <button className="coach-button coach-quiet development-remove" type="button" disabled={busy} onClick={() => remove(moment.id)}>Delete moment</button>
          </div>
        </>}
        </details>
        {question?.momentId === moment.id && <form className="development-form development-clarification" onSubmit={event => {
          event.preventDefault(); test(moment.id, question.reply);
        }}>
          <h4>Clarify this reconstruction</h4>
          <div aria-live="polite">{question.messages.map((message, index) => <p key={index}>{message}</p>)}</div>
          <label className="coach-field">Additional match context<textarea maxLength={6000} rows={3} value={question.reply} disabled={busy}
            onChange={event => editReply(event.target.value)} /></label>
          <div className="coach-actions development-actions">
            <button className="coach-button coach-primary" type="submit" disabled={busy || !question.reply.trim()}>Send clarification</button>
            <button className="coach-button coach-quiet" type="button" disabled={busy} onClick={dismissQuestion}>Discard clarification</button>
          </div>
        </form>}
      </article>)}</div>
    </section>
  </div>;
}
