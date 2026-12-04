import type { AiRevision, AiSession, ModelMeta, SampleCondition, TacticalPlan } from './contracts';
import type { CoachConstraint } from '../coach/contracts';
import { parseRevision, parseSession } from './validation';

export interface ModelStatus { ready: boolean; provider: string; model: string; message: string }
export interface Generated { session: AiSession; meta: ModelMeta }
export interface SavedExample extends Generated { prompt: string; savedExample: true; translatedFrom?: string }
export interface Revised { revision: AiRevision; meta: ModelMeta }
export const MAX_PLANS = 5;

async function json<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (HTTP ${response.status}).`);
  }
  if (!data || typeof data !== 'object') throw new Error('The model service did not return JSON. Make sure the app is running through the local server.');
  return data as T;
}

function post<T>(path: string, body: object, signal: AbortSignal) {
  return json<T>(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, signal });
}

export function checkModel(signal: AbortSignal): Promise<ModelStatus> {
  return json('/api/ai/status', { signal });
}

export async function generateSession(prompt: string, signal: AbortSignal): Promise<Generated> {
  const { session, meta } = await post<Generated>('/api/ai/generate', { prompt }, signal);
  return { session: parseSession(session), meta };
}

export async function revisePlan(session: AiSession, planId: string, condition: SampleCondition, signal: AbortSignal, constraints: CoachConstraint[] = []): Promise<Revised> {
  const { revision, meta } = await post<Revised>('/api/ai/revise', { session, planId, condition, constraints }, signal);
  return { revision: parseRevision(revision, session.scene), meta };
}

export async function loadSavedExample(signal: AbortSignal): Promise<SavedExample> {
  const saved = await json<SavedExample>(`${import.meta.env.BASE_URL}data/ai-example.json`, { signal });
  if (saved.savedExample !== true || typeof saved.prompt !== 'string') throw new Error('The file is not marked as a saved AI example.');
  return { ...saved, session: parseSession(saved.session) };
}

export function createRevisionSession(session: AiSession, planId: string, revision: TacticalPlan): AiSession {
  const original = session.plans.find(plan => plan.id === planId);
  if (!original || [...session.plans, ...session.opponents].some(plan => plan.id === revision.id)) throw new Error('The revised plan has an invalid identifier.');
  if (session.plans.length >= MAX_PLANS) throw new Error(`This experiment supports at most ${MAX_PLANS} attack plans.`);
  return { ...session, plans: [...session.plans, revision] };
}

export function sharedConditionPool(before: SampleCondition[], after: SampleCondition[]) {
  return before.length === after.length && before.every((a, i) => {
    const b = after[i];
    return a.opponentId === b.opponentId && a.seed === b.seed
      && a.reaction === b.reaction && a.pace === b.pace && a.passError === b.passError;
  });
}

export function changedStepIds(plan: TacticalPlan, comparison: TacticalPlan) {
  const keys = (candidate: TacticalPlan) => candidate.steps.map(step => JSON.stringify([
    step.actorId, step.kind, step.target.x, step.target.y, step.targetId, step.start, step.end,
    step.after === null ? null : candidate.steps.findIndex(item => item.id === step.after), step.condition, step.radius,
  ]));
  const current = keys(plan);
  const other = keys(comparison);
  const unmatched = new Set(current.flatMap((key, i) => {
    const match = other.indexOf(key);
    if (match < 0) return [plan.steps[i].id];
    other[match] = '';
    return [];
  }));
  if (!unmatched.size && current.length === other.length && other.every(key => !key)) {
    const originalOrder = keys(comparison);
    current.forEach((key, i) => { if (key !== originalOrder[i]) unmatched.add(plan.steps[i].id); });
  }
  return unmatched;
}
