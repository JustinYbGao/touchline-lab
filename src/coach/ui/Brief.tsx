import { useEffect, useRef } from 'react';
import { ArrowRight, Check, ChevronDown, ClipboardCheck, FileText, Sparkles } from 'lucide-react';
import { ENGINE_VERSION } from '../contracts';
import type { CaseRevision, CoachAnalysis } from '../contracts';
import { EmptyView, EvidenceLinks, ModelReceipt, TextList } from './shared';
import { SimulationFactsCard } from './SimulationFacts';
import type { OpenEvidence } from './shared';

const VERDICTS = {
  recommendation: 'Recommendation',
  conditional: 'Conditional guidance',
  'insufficient-evidence': 'Insufficient evidence',
};

export function CoachNotes({ id, note, reviewed, setNote, setReviewed, disabled }: {
  id: string; note: string; reviewed: boolean; setNote: (value: string) => void; setReviewed: (value: boolean) => void; disabled: boolean;
}) {
  return <details className="coach-card coach-review coach-fold">
    <summary><ClipboardCheck size={18} /><strong>Coach notes</strong>{reviewed && <span className="coach-chip"><Check size={13} /> Reviewed</span>}<ChevronDown className="fold-chevron" size={16} /></summary>
    <div className="coach-review-fields">
    <div className="coach-field">
      <label htmlFor={`${id}-note`}>{id === 'brief' ? 'Coach instruction or note' : 'Session notes'}</label>
      <textarea id={`${id}-note`} maxLength={4000} value={note} rows={3} onChange={event => setNote(event.target.value)} disabled={disabled}
        placeholder={id === 'brief' ? 'Write the instruction you want to take to the pitch.' : 'Record what to look for or change during the session.'} />
    </div>
    {note && <p className="coach-print-note">{note}</p>}
    <label className="coach-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} disabled={disabled} /> Reviewed by coach</label>
    {reviewed && <p className="coach-print-note">Reviewed by coach</p>}
    </div>
  </details>;
}

export function Brief({ revision, analysis, busy, canGenerate, generate, notes, open }: {
  revision: CaseRevision; analysis?: CoachAnalysis; busy: boolean; canGenerate: boolean; generate: () => void;
  notes: (patch: Pick<CaseRevision, 'coachNote'> | Pick<CaseRevision, 'reviewed'>) => void; open: OpenEvidence;
}) {
  const artifact = revision.brief;
  const root = useRef<HTMLDivElement>(null);
  const printed = useRef<HTMLDetailsElement[] | null>(null);
  // Print the whole page, including the runs and steps that are folded on screen.
  useEffect(() => {
    const prepare = () => {
      if (printed.current !== null) return;
      printed.current = Array.from(root.current?.querySelectorAll<HTMLDetailsElement>('details:not([open])') ?? []);
      printed.current.forEach(item => { item.open = true; });
    };
    const restore = () => { printed.current?.forEach(item => { item.open = false; }); printed.current = null; };
    window.addEventListener('beforeprint', prepare); window.addEventListener('afterprint', restore);
    return () => { window.removeEventListener('beforeprint', prepare); window.removeEventListener('afterprint', restore); };
  }, []);
  const stale = !!artifact && artifact.engineVersion !== ENGINE_VERSION;
  const brief = !stale ? artifact?.value : undefined;
  if (!brief) return <div className="coach-stack" ref={root}>
    <SimulationFactsCard revision={revision} analysis={analysis} open={open} />
    <EmptyView title={stale ? 'This brief needs a refresh' : 'Generate a coaching brief'}
      detail={stale ? 'The simulation engine changed after this brief was saved. Refresh the evidence and build a new brief.'
        : 'Use the tested simulations to turn options into conditions, cues and fallback instructions.'}
      next={!canGenerate ? { view: 'scenario', label: 'Review and analyze the situation' } : undefined} />
    {canGenerate && <button className="coach-button coach-primary coach-fit" type="button" disabled={busy} onClick={generate}>
      <Sparkles size={18} /> {stale ? 'Refresh coaching brief' : 'Generate coaching brief'}
    </button>}
  </div>;

  const measured = analysis ?? (revision.evidence?.engineVersion === ENGINE_VERSION ? revision.evidence : undefined);
  const invalid = new Set(measured?.violations.map(violation => violation.planId));
  const recommendations = brief.recommendations.filter(item => !invalid.has(item.planId));
  const planName = (id: string) => revision.session.plans.find(plan => plan.id === id)?.title ?? id;
  return <div className="coach-stack" ref={root}>
    <SimulationFactsCard revision={revision} analysis={analysis} open={open} />
    <p className="coach-section-label">Coaching advice <span>Written by AI from the results above. Any change it suggests has not been simulated yet.</span></p>
    <section className="coach-card coach-brief-summary">
      <div className="coach-card-heading coach-between">
        <div className="coach-inline"><FileText size={18} /><h2>The decision</h2></div>
        <span className="coach-chip">{recommendations.length < brief.recommendations.length ? 'Needs coach review' : VERDICTS[brief.verdict]}</span>
      </div>
      {recommendations.length < brief.recommendations.length
        ? <p className="coach-warning">The latest constraint checks exclude options originally referenced by this brief.</p>
        : <><h3>{brief.headline}</h3><details className="coach-disclosure"><summary>Reasoning & limitations</summary><p>{brief.summary}</p></details></>}
    </section>
    {recommendations.map((item, index) => <details className="coach-card coach-recommendation coach-fold" key={item.planId} open={index === 0}>
      <summary><span className="coach-option-number">{String(index + 1).padStart(2, '0')}</span><h2>{planName(item.planId)}</h2><ChevronDown className="fold-chevron" size={17} /></summary>
      <div className="coach-recommendation-content">
      <p className="coach-instruction">{item.instruction}</p>
      <details className="coach-disclosure"><summary>Triggers, risks & fallback</summary>
      <div className="coach-brief-conditions">
        <div><h3>Use when</h3><TextList items={item.when} /></div>
        <div><h3>Watch for</h3><TextList items={item.watchFor} /></div>
        <div><h3>Avoid when</h3><TextList items={item.avoidWhen} /></div>
      </div>
      <dl className="coach-brief-tradeoffs">
        <dt>Tradeoff</dt><dd>{item.tradeoff}</dd>
        {item.fallbackPlanId && !invalid.has(item.fallbackPlanId) && <><dt>Fallback</dt><dd>{planName(item.fallbackPlanId)}</dd></>}
      </dl>
      </details>
      <EvidenceLinks ids={item.evidenceIds} items={measured?.evidence ?? []} open={open} />
      </div>
    </details>)}
    {brief.questions.length > 0 && <details className="coach-card coach-fold">
      <summary><strong>Questions to verify</strong><span className="coach-count">{brief.questions.length}</span><ChevronDown className="fold-chevron" size={17} /></summary><TextList items={brief.questions} />
    </details>}
    <CoachNotes id="brief" note={revision.coachNote ?? ''} reviewed={revision.reviewed ?? false}
      setNote={coachNote => notes({ coachNote })} setReviewed={reviewed => notes({ reviewed })} disabled={busy} />
    <div className="coach-actions">
      <a className="coach-button coach-quiet" href="#scenario">Change the situation</a>
      <a className="coach-button coach-primary" href="#training">Build a practice <ArrowRight size={17} /></a>
    </div>
    {artifact && <ModelReceipt meta={artifact.meta} />}
  </div>;
}
