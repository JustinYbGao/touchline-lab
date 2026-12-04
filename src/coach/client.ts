import type { ModelMeta } from '../ai/contracts';
import { ENGINE_VERSION, type CaseRevision, type CoachAnalysis, type CoachMessage, type CoachingBrief, type IntakeReply, type Purpose, type TrainingPlan, type TrainingResources, type UpdateReply } from './contracts';
import { parseIntake, parseUpdate } from './validation';
import { parseExtractedMoments, reviewScopeMatches, validateDevelopmentReview } from './development-schema';
import { createReviewInput, reviewScope, type Development, type DevelopmentReview, type DevelopmentReviewScope, type MomentInput } from './development';
import { validateIntakeBoard, type IntakeBoardInput } from './intake-board';

async function post<T>(route: string, body: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/ai/coach/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw new Error(value?.error ?? `The coach service returned HTTP ${response.status}.`);
  return value as T;
}

function context(revision: CaseRevision) {
  return { revisionId: revision.id, session: revision.session, constraints: revision.constraints, needsProgramRefresh: revision.needsProgramRefresh };
}

export async function createSituation(prompt: string, purpose: Purpose, signal?: AbortSignal, conversation: CoachMessage[] = [], board?: IntakeBoardInput): Promise<IntakeReply> {
  const bounded = conversation.length > 10 ? [conversation[0], ...conversation.slice(-9)] : conversation;
  const input = validateIntakeBoard(board);
  const { meta, ...reply } = await post<IntakeReply>('intake', { prompt, purpose, conversation: bounded, ...(input ? { board: input } : {}) }, signal);
  return { ...parseIntake(reply, input), meta };
}
export async function updateSituation(revision: CaseRevision, message: string, mode: 'discussion' | 'programs' | 'repair', signal?: AbortSignal, conversation: CoachMessage[] = [], selection?: { planId?: string; evidenceId?: string }): Promise<UpdateReply> {
  const { meta, ...reply } = await post<UpdateReply>('discuss', { ...context(revision), message, mode,
    conversation: conversation.slice(-10), hasEvidence: revision.evidence?.engineVersion === ENGINE_VERSION,
    ...(selection ? { selection } : {}), ...(revision.brief?.engineVersion === ENGINE_VERSION && !revision.needsProgramRefresh ? { brief: revision.brief.value } : {}) }, signal);
  const unchangedRepair = mode === 'repair' && reply.kind === 'explanation' && reply.patch === null;
  return { ...parseUpdate(reply, revision, mode !== 'discussion' && !unchangedRepair), meta };
}
export function getCoachingBrief(revision: CaseRevision, signal?: AbortSignal): Promise<{ brief: CoachingBrief; meta: ModelMeta }> {
  return post('brief', context(revision), signal);
}
export function getTrainingPlan(revision: CaseRevision, brief: CoachingBrief, resources: TrainingResources, signal?: AbortSignal): Promise<{ training: TrainingPlan; meta: ModelMeta }> {
  return post('training', { ...context(revision), brief, resources }, signal);
}

export async function extractObservations(notes: string, signal?: AbortSignal): Promise<{ moments: MomentInput[]; meta: ModelMeta }> {
  const { moments, meta } = await post<{ moments: MomentInput[]; meta: ModelMeta }>('extract-observations', { notes }, signal);
  return { moments: parseExtractedMoments({ moments }, notes), meta };
}
export async function reviewDevelopment(development: Development, signal?: AbortSignal): Promise<{ review: DevelopmentReview; meta: ModelMeta; scope: DevelopmentReviewScope }> {
  const evidence = createReviewInput(development);
  const { review, meta, scope } = await post<{ review: DevelopmentReview; meta: ModelMeta; scope: DevelopmentReviewScope }>('review-development', { evidence }, signal);
  const expected = reviewScope(evidence);
  if (!reviewScopeMatches(scope, expected)) throw new Error('The development review returned a different evidence selection.');
  return { review: validateDevelopmentReview(review, [...scope.momentIds, ...scope.repIds]), meta, scope };
}

export function analyzeRevision(revision: CaseRevision, onProgress?: (message: string) => void, signal?: AbortSignal): Promise<CoachAnalysis> {
  if (revision.needsProgramRefresh) return Promise.reject(new Error('Refresh the tactical programs after changing the situation.'));
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Cancelled', 'AbortError')); return; }
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => { worker.terminate(); signal?.removeEventListener('abort', abort); };
    const abort = () => { finish(); reject(new DOMException('Cancelled', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = event => {
      if (event.data.type === 'progress') onProgress?.(event.data.message);
      else if (event.data.type === 'complete') { finish(); resolve(event.data.result); }
      else { finish(); reject(new Error(event.data.message)); }
    };
    worker.onerror = event => { finish(); reject(new Error(event.message || 'Analysis worker failed.')); };
    worker.postMessage(revision);
  });
}
