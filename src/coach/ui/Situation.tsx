import { ArrowRight, CornerDownLeft, Flag, GitBranch, Goal, Move, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import Pitch from '../../components/Pitch';
import { PitchStage } from './FootballVisuals';
import type { Point } from '../../domain';
import type { CaseRevision, CoachCase, CoachMessage, Purpose } from '../contracts';
import { TextList } from './shared';
import { IntakeBoard } from './IntakeBoard';
import type { IntakeBoardDraft } from '../intake-board';
import { TestingIdentity } from './TacticalTests';

export const PURPOSE_LABELS: Record<Purpose, string> = {
  'match-preparation': 'Match preparation',
  'half-time-adjustment': 'Half-time adjustment',
};

const REVISION_LABELS: Record<CaseRevision['kind'], string> = {
  initial: 'Initial situation',
  correction: 'Correction',
  'what-if': 'What-if branch',
  manual: 'Board correction',
  revision: 'Revised options',
};

function Conversation({ messages, label }: { messages: CoachMessage[]; label: string }) {
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages.length]);
  return messages.length > 0 && <div ref={thread} className="coach-thread" role="log" aria-label={label} tabIndex={0}>
    {messages.map(message => <div key={message.id} className={`coach-message is-${message.role}`}>
      <strong>{message.role === 'coach' ? 'Coach' : 'Assistant'}</strong><p>{message.text}</p>
    </div>)}
  </div>;
}

export function Discussion({ messages, value, setValue, submit, disabled, compact = false }: {
  messages: CoachMessage[]; value: string; setValue: (value: string) => void; submit: () => void;
  disabled: boolean; compact?: boolean;
}) {
  return <section className="coach-card coach-discussion" aria-label="Coaching discussion">
    <div className="coach-card-heading"><Sparkles size={19} /><h2>Coaching discussion</h2></div>
    {messages.length > 0 && <details className="coach-disclosure coach-chat-history"><summary>Discussion history <span className="coach-count">{messages.length}</span></summary><Conversation messages={messages} label="Discussion history" /></details>}
    <form className="coach-composer" onSubmit={event => { event.preventDefault(); submit(); }}>
      <label htmlFor={compact ? 'compare-message' : 'situation-message'}>Ask a question or change a condition</label>
      <textarea id={compact ? 'compare-message' : 'situation-message'} maxLength={4000} rows={2} value={value}
        placeholder={compact ? 'What if their holding midfielder closes the passing lane sooner?' : 'Their holding midfielder is covering #10, and our right back needs to stay behind the ball.'}
        onChange={event => setValue(event.target.value)} />
      <button className="coach-button coach-quiet" type="submit" disabled={disabled || !value.trim()}>Send <CornerDownLeft size={16} /></button>
    </form>
  </section>;
}

const WINGER_PROMPT = 'Our #7 receives wide on the right, just outside the box. Their left-back blocks the inside lane, #9 is running to the near post and our #2 is available behind the ball. #7 usually cuts inside to shoot without looking up. Help him recognise when to cross, combine or keep carrying. Keep our holding midfielder behind the ball.';

export function Intake({ purpose, setPurpose, value, setValue, messages, submit, example, busy, notebook, board, setBoard, canSubmit }: {
  purpose: Purpose; setPurpose: (value: Purpose) => void; value: string; setValue: (value: string) => void;
  messages: CoachMessage[]; submit: () => void; example: () => void; busy: boolean; notebook?: () => void;
  board?: IntakeBoardDraft; setBoard: (board: IntakeBoardDraft) => void;
  canSubmit: boolean;
}) {
  function send(event: FormEvent) {
    event.preventDefault();
    submit();
  }
  return <div className="coach-intake">
    <form className="coach-card coach-intake-form" onSubmit={send}>
      <div className="coach-card-heading"><Goal size={20} /><h2>{messages.length ? 'One more detail' : 'Describe one football moment'}</h2></div>
      <Conversation messages={messages} label="Intake discussion" />
      <div className="coach-field">
        <label htmlFor="coach-intake">{messages.length ? 'Answer in words, or update the board' : 'What is happening, and what should the player do better?'}</label>
        <textarea id="coach-intake" maxLength={4000} rows={6} value={value} disabled={busy} onChange={event => setValue(event.target.value)}
          placeholder="For example: Our right winger keeps cutting inside to shoot. The defender blocks that lane, but our striker is making a near-post run. Help him recognise when to release the ball…" />
      </div>
      {!messages.length && <div className="intake-prompt-help"><span>Use words for the problem. Use the board for positions.</span>{!value.trim() && <button type="button" disabled={busy} onClick={() => setValue(WINGER_PROMPT)}>Use this winger prompt <ArrowRight size={13} /></button>}</div>}
      <details className="coach-disclosure intake-context"><summary>Context: {PURPOSE_LABELS[purpose]}</summary>
        <fieldset className="coach-purpose">
          <legend>What are you preparing for?</legend>
          {Object.entries(PURPOSE_LABELS).map(([id, label]) => <label key={id}>
            <input type="radio" name="purpose" value={id} checked={purpose === id} onChange={() => setPurpose(id as Purpose)} disabled={busy} />
            <span>{label}</span>
          </label>)}
        </fieldset>
      </details>
      <div className="coach-actions coach-intake-actions">
        <button className="coach-button coach-primary" type="submit" disabled={busy || !canSubmit}>{busy ? 'Working…' : messages.length ? 'Send details' : board?.placedIds.length ? 'Build from text & board' : 'Build my situation'} <ArrowRight size={18} /></button>
        <button className="coach-button coach-quiet" type="button" onClick={example} disabled={busy}>Try a complete example</button>
      </div>
      <p className="intake-example-note">The example includes a saved board, tested options and a training plan.</p>
      <TestingIdentity />
      {notebook && <div className="intake-notebook"><span>Working from match notes or a clip?</span><button type="button" disabled={busy} onClick={notebook}>Open a player notebook <ArrowRight size={14} /></button></div>}
    </form>
    <IntakeBoard value={board} onChange={setBoard} busy={busy} />
  </div>;
}

export function Situation({ current, revision, busy, onMove, onSelectRevision, onAnalyze, discussion, hasEvidence }: {
  current: CoachCase; revision: CaseRevision; busy: boolean; onMove: (id: number, point: Point) => void;
  onSelectRevision: (id: string) => void; onAnalyze: () => void; discussion: ReactNode; hasEvidence: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const { scene, facts, assumptions, limitations, brief } = revision.session;
  const focus = scene.players.find(player => player.id === scene.focusId);
  const localPlayers = scene.players.filter(player => Math.hypot(player.x - scene.ball.x, player.y - scene.ball.y) <= 36 || player.id === scene.focusId);
  const board = showAll ? scene : { ...scene, players: localPlayers };

  return <div className="coach-stack">
    <div className="coach-split">
      <section className="coach-card coach-board">
        <div className="coach-card-heading coach-between">
          <div className="coach-inline"><Goal size={20} /><h2>Starting positions</h2></div>
          <div className="coach-segment" aria-label="Pitch view" role="group">
            <button type="button" aria-pressed={!showAll} onClick={() => setShowAll(false)}>Decision area</button>
            <button type="button" aria-pressed={showAll} onClick={() => setShowAll(true)}>Full teams</button>
          </div>
        </div>
        <PitchStage><Pitch scenario={board} paths={false} editable={!busy} onMove={onMove} /></PitchStage>
        <p className="coach-caption"><Move size={15} /> Drag a player to correct their starting position. {focus && <>Focus on #{focus.number} · {focus.role}.</>}</p>
      </section>
      <section className="coach-card coach-situation-facts">
        <div className="coach-card-heading"><Flag size={18} /><h2>Check the situation</h2></div>
        <details className="coach-disclosure"><summary>Situation summary</summary><h3>{revision.session.title}</h3><p>{brief}</p></details>
        <details className="coach-disclosure"><summary>Coach-provided <span className="coach-count">{facts.length}</span></summary><TextList items={facts} empty="No facts recorded yet." /></details>
        <details className="coach-disclosure" open={!hasEvidence && assumptions.length > 0}><summary>AI assumptions <span className="coach-count">{assumptions.length}</span></summary><TextList items={assumptions} empty="No assumptions recorded." /></details>
        <details className="coach-disclosure"><summary>Unknowns & limits <span className="coach-count">{limitations.length}</span></summary>{hasEvidence && <p className="coach-muted">Notes recorded when this situation was drafted.</p>}<TextList items={limitations} empty="No limitations listed." /></details>
        {revision.constraints.length > 0 && <details className="coach-disclosure" open={!hasEvidence}><summary>Coach constraints <span className="coach-count">{revision.constraints.length}</span></summary>
          <ul className="coach-list">{revision.constraints.map((constraint, index) =>
            <li key={index}>{constraint.text}{constraint.kind === 'note' && <small> · Requires coach review</small>}</li>)}</ul>
        </details>}
      </section>
    </div>
    <div className="coach-split coach-split-bottom">
      {discussion}
      <section className="coach-card coach-version">
        <div className="coach-card-heading"><GitBranch size={18} /><h2>Situation history</h2></div>
        <div className="coach-inline coach-wrap">
          <span className="coach-chip">{REVISION_LABELS[revision.kind]}</span>
          {revision.label !== REVISION_LABELS[revision.kind] && <span className="coach-muted">{revision.label}</span>}
        </div>
        {revision.changes.length > 0 && <details className="coach-disclosure"><summary>Changes in this version</summary><TextList items={revision.changes} /></details>}
        {revision.parentId && !hasEvidence && <p className="coach-cue coach-muted">Awaiting analysis for this version.</p>}
        <div className="coach-field">
          <label htmlFor="coach-versions">Version</label>
          <select id="coach-versions" value={revision.id} onChange={event => onSelectRevision(event.target.value)} disabled={busy}>
            {[...current.revisions].reverse().map(item => <option value={item.id} key={item.id}>
              {REVISION_LABELS[item.kind]}{item.label !== REVISION_LABELS[item.kind] && ` · ${item.label}`}
            </option>)}
          </select>
        </div>
        <div className="coach-actions">
          {revision.parentId && <button className="coach-button coach-quiet" type="button" disabled={busy}
            onClick={() => revision.parentId && onSelectRevision(revision.parentId)}><RotateCcw size={16} /> Undo to parent</button>}
          {hasEvidence
            ? <a className="coach-button coach-primary" href="#compare">Open test results <ArrowRight size={18} /></a>
            : <button className="coach-button coach-primary" type="button" onClick={onAnalyze} disabled={busy}>Run test suite <ArrowRight size={18} /></button>}
        </div>
      </section>
    </div>
  </div>;
}
