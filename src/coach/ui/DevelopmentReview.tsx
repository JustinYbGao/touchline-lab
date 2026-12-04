import { BookOpenCheck, ChevronDown, Link2, Sparkles } from 'lucide-react';
import { useId } from 'react';
import { assessmentSummary, evidenceIds } from '../development';
import type { Development, Repetition } from '../development';
import { ModelReceipt, TextList } from './shared';
import { MOMENT_SOURCE_LABELS } from './workflow';

type Assessments = Pick<Repetition, 'scan' | 'decision' | 'execution'>;
const scanLabels = { seen: 'Scan observed', 'not-seen': 'No scan observed', unknown: 'Unknown / not visible' };
const decisionLabels = { appropriate: 'Appropriate', questionable: 'Questionable', unknown: 'Unknown' };
const executionLabels = { successful: 'Successful', unsuccessful: 'Unsuccessful', unknown: 'Unknown' };

function AssessmentField<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Record<T, string>; onChange: (value: T) => void;
}) {
  const id = useId();
  return <fieldset className="development-assessment">
    <legend>{label}</legend>
    <div>{(Object.keys(options) as T[]).map(option => <label key={option}>
      <input type="radio" name={id} checked={value === option} onChange={() => onChange(option)} />
      <span>{options[option]}</span>
    </label>)}</div>
  </fieldset>;
}

export function AssessmentFields({ values, onChange }: { values: Assessments; onChange: (patch: Partial<Assessments>) => void }) {
  return <div className="development-assessment-grid">
    <AssessmentField label="Scan observed" value={values.scan} options={scanLabels} onChange={scan => onChange({ scan })} />
    <AssessmentField label="Decision" value={values.decision} options={decisionLabels} onChange={decision => onChange({ decision })} />
    <AssessmentField label="Execution" value={values.execution} options={executionLabels} onChange={execution => onChange({ execution })} />
  </div>;
}

export function AssessmentLabels({ values }: { values: Assessments }) {
  return <ul className="development-assessment-labels" aria-label="Assessments">
    <li>Scan <strong>{scanLabels[values.scan]}</strong></li>
    <li>Decision <strong>{decisionLabels[values.decision]}</strong></li>
    <li>Execution <strong>{executionLabels[values.execution]}</strong></li>
  </ul>;
}

export function AssessmentStats({ values }: { values: ReturnType<typeof assessmentSummary> }) {
  const rows = [ ['Scan seen', values.scan], ['Appropriate choice', values.decision], ['Successful execution', values.execution] ] as const;
  return <dl className="development-stats">
    {rows.map(([label, counts]) => <div key={label}>
      <dt>{label}</dt>
      <dd><strong>{counts.positive}/{counts.assessed}</strong> assessed <span>{counts.unknown} unknown</span></dd>
    </div>)}
  </dl>;
}

export function DevelopmentReviewPanel({ development, busy, generate, openSource }: {
  development: Development; busy: boolean; generate: () => void; openSource: (id: string) => void;
}) {
  const record = development.review;
  const review = record?.value;
  const scope = record?.scope;
  const scopeIds = scope ? [...scope.momentIds, ...scope.repIds] : evidenceIds(development);
  const labels = new Map<string, string>();
  for (const moment of development.moments) if (moment.status === 'confirmed') labels.set(moment.id, `${MOMENT_SOURCE_LABELS[moment.source]} · ${moment.title}`);
  for (const session of development.sessions) session.reps.forEach((rep, index) => labels.set(rep.id, `Field session · ${session.label} · Rep ${index + 1}`));

  function links(ids: string[]) {
    return ids.length ? <div className="development-source-links">{ids.map(id => <button key={id} type="button" onClick={() => openSource(id)}>
      <Link2 size={14} /> <span>{labels.get(id) ?? 'Evidence source'}</span>
    </button>)}</div> : <p className="coach-muted">None cited.</p>;
  }

  return <section className="coach-card development-review" id="development-review" tabIndex={-1} aria-labelledby="development-review-heading">
    <div className="development-section-heading">
      <div className="coach-card-heading"><BookOpenCheck size={21} /><h2 id="development-review-heading">Development review</h2></div>
      <button type="button" className={`coach-button ${review ? 'coach-quiet' : 'coach-primary'}`} disabled={busy || !evidenceIds(development).length} onClick={generate}>
        <Sparkles size={17} /> {review ? 'Refresh review' : 'Generate review'}
      </button>
    </div>
    {review && record ? <div className="development-review-body">
      <h3>{review.headline}</h3>
      <p className="coach-muted development-review-scope">{scope ? `${scope.momentsUsed}/${scope.momentsTotal} moments · ${scope.repsUsed}/${scope.repsTotal} field reps${scope.excerpted ? ' · Excerpted' : ''}` : `${scopeIds.length} evidence sources`} · Hypotheses to test</p>
      {review.hypotheses.map((hypothesis, index) => <details className="development-hypothesis coach-fold" key={index}>
        <summary><span className="development-hypothesis-category">{hypothesis.category}</span><strong>{hypothesis.title}</strong><ChevronDown size={16} className="fold-chevron" /></summary>
        <p>{hypothesis.explanation}</p>
        <dl className="development-review-sources">
          <div><dt>Supports</dt><dd>{links(hypothesis.supportIds)}</dd></div>
          <div><dt>Challenges</dt><dd>{links(hypothesis.challengeIds)}</dd></div>
        </dl>
        <p className="development-next-check"><strong>Check next</strong> {hypothesis.checkNext}</p>
      </details>)}
      <details className="coach-disclosure"><summary>Next training focus</summary><div className="development-review-sources">
        <div><h3>Training focus</h3><TextList items={review.trainingFocus} /></div>
        <div><h3>Ask the player</h3><p>{review.playerQuestion}</p></div>
      </div></details>
      <details className="coach-disclosure"><summary>Full analysis & sources</summary>
        <p>{review.summary}</p>
        {review.limitations.length > 0 && <div className="development-next-check"><h3>Limits</h3><TextList items={review.limitations} /></div>}
        <h3 className="development-next-check">Included evidence</h3>{links(scopeIds)}
      </details>
      <ModelReceipt meta={record.meta} />
    </div> : <p className="coach-muted">{labels.size ? 'Review up to 20 recent confirmed moments and 40 recent field repetitions for patterns worth testing.' : 'Confirm a moment or log a field repetition to enable review.'}</p>}
  </section>;
}
