import type { AiRevision, AiSession, CounterEvidence, ModelMeta } from '../ai/contracts';
import { parseRevision } from '../ai/validation.ts';
import { computeRevisionRetest } from './retest.ts';
import { planFingerprint } from '../ai/program.ts';
import type { Point } from '../domain';
import { DEFAULT_RESOURCES, type CaseRevision, type CoachAnalysis, type CoachCase, type CoachConstraint, type Purpose, type TrainingResources, type UpdateReply } from './contracts';
import { evidenceManifest } from './evidence.ts';
import { parseCoachSession, parseUpdate, patchedSession, validateConstraints, validateResources } from './validation.ts';
import { emptyDevelopment } from './development.ts';

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

export function activeRevision(current: CoachCase): CaseRevision {
  const revision = current.revisions.find(r => r.id === current.activeRevisionId);
  if (!revision) throw new Error('The selected case version is missing.');
  return revision;
}

export function createPlayerCase(): CoachCase {
  return { id: id(), title: 'Player development file', purpose: 'match-preparation', prompt: 'Player evidence and decision training',
    createdAt: now(), updatedAt: now(), activeRevisionId: '', revisions: [], messages: [], resources: { ...DEFAULT_RESOURCES }, development: emptyDevelopment() };
}

export function createCase(session: AiSession, prompt: string, purpose: Purpose, options: { constraints?: CoachConstraint[]; meta?: ModelMeta; savedExample?: boolean; resources?: TrainingResources } = {}): CoachCase {
  const revision: CaseRevision = { id: id(), parentId: null, kind: 'initial', label: 'Initial situation', createdAt: now(),
    session: parseCoachSession(session), constraints: validateConstraints(options.constraints ?? [], session), changes: ['Created the initial situation.'],
    needsProgramRefresh: false, savedExample: options.savedExample ?? false, ...(options.meta ? { meta: options.meta } : {}) };
  return { id: id(), title: session.title, purpose, prompt, createdAt: now(), updatedAt: now(), activeRevisionId: revision.id,
    revisions: [revision], messages: [{ id: id(), role: 'coach', text: prompt, revisionId: revision.id }], resources: validateResources(options.resources ?? DEFAULT_RESOURCES) };
}

function addRevision(current: CoachCase, patch: Pick<CaseRevision, 'session' | 'constraints' | 'kind' | 'label' | 'changes' | 'needsProgramRefresh'> & { meta?: ModelMeta }): CoachCase {
  if (current.revisions.length >= 200) throw new Error('This case has reached 200 versions. Export it and start a new case to continue.');
  const parent = activeRevision(current);
  const revision: CaseRevision = { ...patch, id: id(), parentId: parent.id, createdAt: now(), savedExample: parent.savedExample };
  return { ...current, title: revision.session.title, updatedAt: now(), activeRevisionId: revision.id, revisions: [...current.revisions, revision] };
}

export function applyUpdate(current: CoachCase, response: UpdateReply, coachMessage: string): CoachCase {
  const before = activeRevision(current);
  const { meta, ...raw } = response;
  const reply = parseUpdate(raw, before);
  let next = current;
  if (reply.patch) {
    const p = reply.patch;
    const session = patchedSession(before, p);
    const constraints = validateConstraints(p.constraints ?? before.constraints, session);
    const changes: string[] = [];
    for (const player of p.players) {
      const old = before.session.scene.players.find(item => item.id === player.id)!;
      if (old.x !== player.x || old.y !== player.y) changes.push(`${old.team === 'home' ? 'Home' : 'Away'} #${old.number}: (${old.x}, ${old.y}) → (${player.x}, ${player.y}).`);
    }
    if (p.ball && JSON.stringify(p.ball) !== JSON.stringify(before.session.scene.ball)) changes.push('Changed the initial ball position.');
    if (p.focusId !== null && p.focusId !== before.session.scene.focusId) changes.push('Changed the player in possession.');
    for (const key of ['facts', 'assumptions'] as const) for (const edit of p[key]) if (before.session[key][edit.index] !== edit.text) changes.push(`${key === 'facts' ? 'Fact' : 'Assumption'}: ${before.session[key][edit.index]} → ${edit.text}`);
    changes.push(...p.addFacts.map(text => `Added fact: ${text}`), ...p.addAssumptions.map(text => `Added assumption: ${text}`));
    for (const key of ['plans', 'opponents'] as const) for (const plan of p[key]) {
      const original = before.session[key].find(item => item.id === plan.id)!;
      if (JSON.stringify(original) === JSON.stringify(plan)) continue;
      changes.push(`${key === 'plans' ? 'Option' : 'Opponent'} updated: ${plan.title}.`);
      const describe = (step: typeof plan.steps[number]) => `${step.kind}${step.targetId !== null ? ` → player ${step.targetId}` : ` → (${step.target.x}, ${step.target.y})`} at ${step.start}–${step.end}s, ${step.condition} (radius ${step.radius}m), ${step.after ? `after ${step.after}` : 'no dependency'}`;
      for (const stepId of new Set([...original.steps, ...plan.steps].map(step => step.id))) {
        const old = original.steps.find(step => step.id === stepId); const next = plan.steps.find(step => step.id === stepId);
        if (JSON.stringify(old) === JSON.stringify(next)) continue;
        const actor = session.scene.players.find(player => player.id === (next ?? old)!.actorId)!;
        changes.push(`${actor.team === 'home' ? 'Home' : 'Away'} #${actor.number}: ${old ? describe(old) : 'no action'} → ${next ? describe(next) : 'removed'}.`);
      }
    }
    if (JSON.stringify(constraints) !== JSON.stringify(before.constraints)) changes.push('Updated coach constraints.');
    const allPrograms = p.plans.length === session.plans.length && p.opponents.length === session.opponents.length;
    const executableChanges = ['plans', 'opponents'].some(key => {
      const collection = key as 'plans' | 'opponents';
      return p[collection].some(plan => planFingerprint(plan) !== planFingerprint(before.session[collection].find(old => old.id === plan.id)!));
    });
    const geometry = JSON.stringify(session.scene) !== JSON.stringify(before.session.scene);
    const context = JSON.stringify([session.facts, session.assumptions, constraints]) !== JSON.stringify([before.session.facts, before.session.assumptions, before.constraints]);
    const needsProgramRefresh = geometry || (before.needsProgramRefresh && !allPrograms) || (context && !executableChanges);
    if (changes.length || before.needsProgramRefresh !== needsProgramRefresh) {
      next = addRevision(current, { session, constraints, kind: reply.kind === 'what-if' ? 'what-if' : 'correction', label: reply.kind === 'what-if' ? 'What-if branch' : 'Situation updated', changes: changes.length ? changes : ['Refreshed programs against the current situation.'], needsProgramRefresh, meta });
    }
  }
  return { ...next, updatedAt: now(), messages: [...next.messages,
    { id: id(), role: 'coach', text: coachMessage, revisionId: next.activeRevisionId },
    { id: id(), role: 'assistant', text: [reply.message, ...reply.questions].join('\n\n'), revisionId: next.activeRevisionId }] };
}

export function movePlayer(current: CoachCase, playerId: number, point: Point): CoachCase {
  const before = activeRevision(current);
  const session = structuredClone(before.session);
  const player = session.scene.players.find(p => p.id === playerId);
  if (!player) throw new Error('Unknown player.');
  if (player.x === point.x && player.y === point.y) return current;
  player.x = Math.round(point.x * 10) / 10; player.y = Math.round(point.y * 10) / 10;
  if (playerId === session.scene.focusId) session.scene.ball = { x: player.x, y: player.y };
  return addRevision(current, { session: parseCoachSession(session), constraints: before.constraints, kind: 'manual', label: `Moved ${player.team} #${player.number}`,
    changes: [`Moved ${player.team} #${player.number} to (${player.x}, ${player.y}).`], needsProgramRefresh: true });
}

/**
 * Adds a revised option as a new version. Scene, opponents and constraints are copied unchanged. When the
 * verified counterexample is supplied, the revised plan is replayed under that exact input and the result is stored.
 */
export function appendCandidate(current: CoachCase, raw: AiRevision, meta: ModelMeta, counter?: CounterEvidence): CoachCase {
  const before = activeRevision(current);
  const revision = parseRevision(raw, before.session.scene);
  if (before.session.plans.length >= 5) throw new Error('This case already has five options.');
  if ([...before.session.plans, ...before.session.opponents].some(p => p.id === revision.plan.id)) throw new Error('The revised candidate needs a new ID.');
  const session = parseCoachSession({ ...before.session, plans: [...before.session.plans, revision.plan] });
  const retest = counter ? computeRevisionRetest(session, counter, revision.plan.id, before.constraints, before.id) : undefined;
  const next = addRevision(current, { session, constraints: before.constraints,
    kind: 'revision', label: revision.plan.title, changes: revision.changes, needsProgramRefresh: before.needsProgramRefresh, meta });
  return retest ? { ...next, revisions: next.revisions.map(r => r.id === next.activeRevisionId ? { ...r, retest } : r) } : next;
}

export function selectRevision(current: CoachCase, revisionId: string): CoachCase {
  if (!current.revisions.some(r => r.id === revisionId)) throw new Error('Unknown case version.');
  return { ...current, activeRevisionId: revisionId, updatedAt: now() };
}

export function setArtifacts(current: CoachCase, patch: Partial<Pick<CaseRevision, 'brief' | 'training' | 'coachNote' | 'reviewed'>>): CoachCase {
  return { ...current, updatedAt: now(), revisions: current.revisions.map(r => r.id === current.activeRevisionId ? { ...r, ...patch } : r) };
}

export function recordAnalysis(current: CoachCase, analysis: CoachAnalysis): CoachCase {
  if (analysis.revisionId !== current.activeRevisionId) throw new Error('This evidence belongs to another case version.');
  return { ...current, updatedAt: now(), revisions: current.revisions.map(r => r.id === analysis.revisionId ? { ...r, evidence: evidenceManifest(analysis) } : r) };
}

export function branchConversation(current: CoachCase) {
  if (!current.revisions.length) return current.messages.filter(message => message.revisionId === null);
  const ancestors = new Set<string>();
  let revision: CaseRevision | undefined = activeRevision(current);
  while (revision) { ancestors.add(revision.id); const parentId: string | null = revision.parentId; revision = current.revisions.find(r => r.id === parentId); }
  return current.messages.filter((message, index) => {
    const answer = current.messages[index + 1];
    // Early saved cases attached a correction's request to the parent and its answer to the child.
    if (message.role === 'coach' && answer?.role === 'assistant' && answer.revisionId !== null && !ancestors.has(answer.revisionId)) return false;
    return message.revisionId === null || ancestors.has(message.revisionId);
  });
}

export function setResources(current: CoachCase, raw: TrainingResources): CoachCase {
  const resources = validateResources(raw);
  if (JSON.stringify(resources) === JSON.stringify(current.resources)) return current;
  return { ...current, resources, updatedAt: now() };
}
