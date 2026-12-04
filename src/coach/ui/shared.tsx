import { ArrowRight, Link2 } from 'lucide-react';
import type { ModelMeta } from '../../ai/contracts';
import type { EvidenceItem } from '../contracts';
import type { View } from './workflow';

export type OpenEvidence = (id: string) => void;

export function TextList({ items, empty }: { items: string[]; empty?: string }) {
  if (!items.length) return empty ? <p className="coach-muted">{empty}</p> : null;
  return <ul className="coach-list">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
}

export function EvidenceLinks({ ids, items, open }: { ids: string[]; items: EvidenceItem[]; open: OpenEvidence }) {
  if (!ids.length) return null;
  const samePlan = new Set(ids.map(id => items.find(item => item.id === id)?.planId)).size === 1;
  const labels = { representative: 'Representative run', worst: 'Weakest run', counterexample: 'Counterexample', alternative: 'Alternative run' };
  return <div className="coach-evidence-links">{ids.map(id => {
    const evidence = items.find(item => item.id === id);
    return <a href="#compare" key={id} title={evidence?.title} onClick={event => { event.preventDefault(); open(id); }}>
      <Link2 size={15} />{evidence ? samePlan ? labels[evidence.kind] : evidence.title : `Replay ${id}`}
    </a>;
  })}</div>;
}

export function EmptyView({ title, detail, next }: { title: string; detail: string; next?: { view: View; label: string } }) {
  return <section className="coach-card coach-empty">
    <h2>{title}</h2><p>{detail}</p>
    {next && <a className="coach-button coach-quiet" href={`#${next.view}`}>{next.label} <ArrowRight size={17} /></a>}
  </section>;
}

export function ModelReceipt({ meta }: { meta: ModelMeta }) {
  return <details className="coach-disclosure coach-model-receipt">
    <summary>Model record</summary>
    <p>{meta.provider} · {meta.model} · {(meta.elapsedMs / 1000).toFixed(1)} s</p>
    {meta.usage && <p>{meta.usage.inputTokens} input tokens · {meta.usage.outputTokens} output tokens · {meta.usage.requests} request{meta.usage.requests === 1 ? '' : 's'}</p>}
    <p>{meta.generatedAt} · {meta.requestId}</p>
  </details>;
}
