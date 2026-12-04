import { ENGINE_VERSION, type CaseRevision, type CoachCase, type RevisionRetest } from './contracts';
import { retestReproduces } from './retest.ts';
import { buildCoachAnalysis, evidenceManifest } from './evidence.ts';
import { BRIEF_SCHEMA, TRAINING_SCHEMA, validateShape } from './schema.ts';
import { parseCoachSession, validateBrief, validateConstraints, validatePractice, validateResources, validateTraining } from './validation.ts';
import { validateDevelopment, validateReconstructionOrigin } from './development-schema.ts';
import { RECONSTRUCTION_PREFIX, reconstructionOrigin } from './development.ts';

export const MAX_CASE_BYTES = 8_000_000;

function validateRetest(raw: unknown, revision: CaseRevision, earlierIds: string[]) {
  const t = raw as RevisionRetest | null;
  const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
  const c = t?.condition as unknown as Record<string, unknown> | undefined;
  if (!t || typeof t !== 'object' || revision.kind !== 'revision' || !earlierIds.includes(t.sourceRevisionId)
    || typeof t.originalPlanId !== 'string' || typeof t.revisedPlanId !== 'string' || typeof t.engineVersion !== 'string'
    || !['baseline', 'alternative'].includes(t.referenceKind) || !['still-fails', 'passes-original-check', 'invalid'].includes(t.outcome)
    || ![t.originalUtility, t.revisedUtility, t.referenceUtility, t.threshold].every(finite)
    || !Array.isArray(t.violations) || !t.violations.every(item => typeof item === 'string')
    || !c || typeof c.opponentId !== 'string' || ![c.reaction, c.pace, c.passError, c.seed].every(finite)
    || !revision.session.plans.some(plan => plan.id === t.originalPlanId)
    || !revision.session.plans.some(plan => plan.id === t.revisedPlanId)
    || !revision.session.opponents.some(opponent => opponent.id === c.opponentId)) throw new Error('Invalid revision retest.');
  const stillFails = t.referenceUtility - t.revisedUtility >= t.threshold;
  if ((t.outcome === 'still-fails' && !stillFails) || (t.outcome === 'passes-original-check' && (stillFails || t.violations.length))
    || (t.outcome === 'invalid' && !t.violations.length)) throw new Error('Revision retest outcome does not match its recorded values.');
  if (t.engineVersion === ENGINE_VERSION && !retestReproduces(revision.session, t)) throw new Error('Saved revision retest does not reproduce under this engine.');
}

function checkCapacity(text: string, current: CoachCase) {
  if (new TextEncoder().encode(text).length > MAX_CASE_BYTES) throw new Error('This case exceeds the 8 MB storage limit. Export a backup before continuing.');
  if (current.revisions.length > 200 || current.messages.length > 1000) throw new Error('This case exceeds the version or conversation limit. Export a backup and start a new case.');
}

export function exportCase(current: CoachCase): string {
  return JSON.stringify({ format: 'touchline-coach-case', version: 1, engineVersion: ENGINE_VERSION, case: current });
}

export function importCase(text: string): CoachCase {
  if (new TextEncoder().encode(text).length > MAX_CASE_BYTES) throw new Error('The case file exceeds 8 MB.');
  const input = JSON.parse(text);
  if (input?.format !== 'touchline-coach-case' || input.version !== 1 || typeof input.engineVersion !== 'string') throw new Error('Unsupported case file.');
  const current = input.case as CoachCase;
  const requiredText = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length < 30000;
  if (!current || ![current.id, current.title, current.prompt, current.createdAt, current.updatedAt].every(requiredText)
    || !['match-preparation', 'half-time-adjustment'].includes(current.purpose)
    || !Array.isArray(current.revisions) || current.revisions.length > 200
    || !Array.isArray(current.messages) || current.messages.length > 1000) throw new Error('Invalid case metadata.');
  current.resources = validateResources(current.resources);
  checkCapacity(text, current);
  const checkNotes = (value: { coachNote?: string; reviewed?: boolean }) => {
    if (value.coachNote !== undefined && (typeof value.coachNote !== 'string' || value.coachNote.length > 4000)) throw new Error('Invalid coach note.');
    if (value.reviewed !== undefined && typeof value.reviewed !== 'boolean') throw new Error('Invalid coach review state.');
  };
  const checkMeta = (meta: unknown) => {
    const m = meta as Record<string, unknown> | null;
    if (!m || ![m.provider, m.model, m.generatedAt, m.requestId].every(requiredText) || typeof m.elapsedMs !== 'number' || !Number.isFinite(m.elapsedMs) || m.elapsedMs < 0) throw new Error('Invalid model provenance.');
    if (m.attempts !== undefined) {
      if (!Array.isArray(m.attempts) || m.attempts.length < 1 || m.attempts.length > 2) throw new Error('Invalid model attempts.');
      for (const item of m.attempts as Record<string, unknown>[]) {
        if (!item || typeof item !== 'object' || !['reasoning', 'fast'].includes(item.mode as string) || typeof item.ms !== 'number' || !Number.isFinite(item.ms) || item.ms < 0
          || (item.finishReason !== undefined && (typeof item.finishReason !== 'string' || item.finishReason.length > 40))
          || (item.correction !== undefined && !['truncated', 'invalid-json', 'schema', 'constraint', 'execution'].includes(item.correction as string))) throw new Error('Invalid model attempt.');
      }
    }
    if (m.usage !== undefined) {
      if (!m.usage || typeof m.usage !== 'object' || Array.isArray(m.usage)) throw new Error('Invalid model usage.');
      const usage = m.usage as Record<string, unknown>;
      for (const key of ['inputTokens', 'outputTokens', 'cachedInputTokens', 'reasoningTokens', 'requests']) if (typeof usage[key] !== 'number' || !Number.isSafeInteger(usage[key]) || (usage[key] as number) < 0) throw new Error('Invalid model usage counter.');
    }
  };
  const ids = current.revisions.map(r => r.id);
  const evidenceOnly = ids.length === 0 && current.activeRevisionId === '' && current.development !== undefined;
  if (new Set(ids).size !== ids.length || (!evidenceOnly && !ids.includes(current.activeRevisionId))) throw new Error('Invalid case version IDs.');
  if (current.development !== undefined) current.development = validateDevelopment(current.development, ids);
  const moments = new Map(current.development?.moments.map(moment => [moment.id, moment]));
  const latestReconstruction = new Map<string, string>();
  for (let index = 0; index < current.revisions.length; index++) {
    const r = current.revisions[index];
    if (![r.id, r.label, r.createdAt].every(requiredText) || !['initial', 'correction', 'what-if', 'manual', 'revision'].includes(r.kind)
      || (r.parentId !== null && !ids.slice(0, index).includes(r.parentId))
      || typeof r.needsProgramRefresh !== 'boolean' || typeof r.savedExample !== 'boolean'
      || !Array.isArray(r.changes) || !r.changes.every(requiredText)) throw new Error('Invalid case version.');
    r.session = parseCoachSession(r.session);
    r.constraints = validateConstraints(r.constraints, r.session);
    checkNotes(r);
    if (r.reconstruction !== undefined) r.reconstruction = validateReconstructionOrigin(r.reconstruction);
    if ((r.reconstruction || r.sourceMomentId !== undefined) && (r.kind !== 'what-if' || !r.label.startsWith(RECONSTRUCTION_PREFIX))) {
      throw new Error('Invalid reconstruction version.');
    }
    if (r.sourceMomentId !== undefined) {
      const moment = moments.get(r.sourceMomentId);
      if (!moment || moment.status !== 'confirmed' || (r.reconstruction && r.reconstruction.momentId !== moment.id)) throw new Error('Invalid source moment for reconstruction.');
      r.reconstruction ??= reconstructionOrigin(moment);
      latestReconstruction.set(moment.id, r.id);
    } else if (r.reconstruction && moments.has(r.reconstruction.momentId)) {
      throw new Error('Reconstruction must link to its existing source moment.');
    }
    if (r.meta) checkMeta(r.meta);
    if (r.retest !== undefined) validateRetest(r.retest, r, ids.slice(0, index));
    for (const [artifact, schema] of [[r.brief, BRIEF_SCHEMA], [r.training, TRAINING_SCHEMA]] as const) {
      if (artifact) {
        validateShape(artifact.value, schema);
        if (typeof artifact.engineVersion !== 'string') throw new Error('Missing artifact provenance.');
        checkMeta(artifact.meta);
      }
    }
    if (r.training) { r.training.resources = validateResources(r.training.resources); checkNotes(r.training); }
    if (r.evidence && (r.evidence.revisionId !== r.id || typeof r.evidence.engineVersion !== 'string')) throw new Error('Invalid evidence provenance.');
    const practiceSessions = current.development?.sessions.filter(session => session.revisionId === r.id) ?? [];
    const needsCurrentEvidence = [r.evidence, r.brief, r.training, ...practiceSessions].some(item => item?.engineVersion === ENGINE_VERSION);
    if (needsCurrentEvidence) {
      if (r.needsProgramRefresh) throw new Error('Unrefreshed programs cannot have current verified artifacts.');
      const analysis = buildCoachAnalysis(r.session, r.constraints, r.id);
      if (r.evidence?.engineVersion === ENGINE_VERSION && JSON.stringify(r.evidence) !== JSON.stringify(evidenceManifest(analysis))) throw new Error('Saved evidence does not reproduce under this engine. Keep the original file and rerun this case.');
      if (r.brief?.engineVersion === ENGINE_VERSION) validateBrief(r.brief.value, r.session, analysis.evidence, analysis.violations.map(v => v.planId));
      if (r.training?.engineVersion === ENGINE_VERSION) validateTraining(r.training.value, r.session, r.training.resources, analysis.evidence);
      for (const session of practiceSessions) if (session.engineVersion === ENGINE_VERSION) {
        validateTraining(session.practice, r.session, session.resources, analysis.evidence);
      }
    }
    for (const session of practiceSessions) if (session.engineVersion !== ENGINE_VERSION) {
      // Earlier logs may predate snapshot provenance or outlive their original manifest.
      const namespace = new Set(r.session.plans.flatMap(plan => ['representative', 'worst', 'counterexample', 'alternative'].map(kind => `${plan.id}:${kind}`)));
      const manifest = session.engineVersion && r.evidence?.engineVersion === session.engineVersion ? r.evidence : undefined;
      if (manifest && !Array.isArray(manifest.evidence)) throw new Error('Invalid historical evidence manifest.');
      const evidenceIds = manifest ? new Set(manifest.evidence.map(e => e?.id).filter(id => namespace.has(id))) : namespace;
      validatePractice(session.practice, r.session, session.resources, evidenceIds);
    }
  }
  for (const moment of moments.values()) {
    if ((latestReconstruction.get(moment.id) ?? null) !== moment.revisionId) throw new Error('Observation must link to its latest reconstruction.');
  }
  for (const message of current.messages) if (![message.id, message.text].every(requiredText) || !['coach', 'assistant'].includes(message.role)
    || (message.revisionId !== null && !ids.includes(message.revisionId))) throw new Error('Invalid conversation history.');
  return structuredClone(current);
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('touchline-coach-cases', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('cases', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Local case storage is unavailable. Export a copy before leaving.'));
  });
}

export async function saveCase(current: CoachCase): Promise<void> {
  const json = exportCase(current);
  checkCapacity(json, current);
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('cases', 'readwrite');
      tx.objectStore('cases').put({ id: current.id, json });
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(new Error('Could not save locally. Export a copy to preserve this case.'));
    });
  } finally { db.close(); }
}

async function storedRecords(): Promise<{ id: string; json: string }[]> {
  const db = await database();
  try {
    return await new Promise<{ id: string; json: string }[]>((resolve, reject) => {
      const request = db.transaction('cases', 'readonly').objectStore('cases').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Could not load local cases.'));
    });
  } finally { db.close(); }
}

export function restoreCases(records: { id: string; json: string }[], onWarning?: (message: string) => void): CoachCase[] {
  const cases: CoachCase[] = [];
  for (const record of records) {
    try { cases.push(importCase(record.json)); }
    catch (error) { onWarning?.(`Case ${record.id} could not be restored: ${(error as Error).message} Its stored copy is preserved in the local backup.`); }
  }
  return cases.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listCases(onWarning?: (message: string) => void): Promise<CoachCase[]> {
  return restoreCases(await storedRecords(), onWarning);
}

export async function exportLocalBackup(): Promise<string> {
  return JSON.stringify({ format: 'touchline-local-recovery', createdAt: new Date().toISOString(), records: await storedRecords() }, null, 2);
}
