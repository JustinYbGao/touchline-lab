import type { Scenario } from '../../domain';
import type { CaseRevision, CoachCase, CoachMessage, Purpose, TrainingPlan, TrainingResources } from '../contracts';
import type { AiSession } from '../../ai/contracts';
import { ENGINE_VERSION, type CoachAnalysis } from '../contracts';
import { emptyDevelopment, RECONSTRUCTION_PREFIX, reconstructionOrigin, removeMoment, saveMoment, type MomentInput, type ObservedMoment } from '../development';
import { intakeBoardInput, type IntakeBoardDraft, type IntakeBoardInput } from '../intake-board';

/** `defaultPlanId` is the plan shown when the coach has not chosen one, e.g. the revised option of a version that stores a retest. */
export function effectiveSelection(session: AiSession, analysis: CoachAnalysis | undefined, selected?: { planId?: string; evidenceId?: string }, defaultPlanId?: string) {
  const requested = analysis?.evidence.find(item => item.id === selected?.evidenceId);
  const plan = session.plans.find(item => item.id === (requested?.planId ?? selected?.planId))
    ?? session.plans.find(item => item.id === defaultPlanId) ?? session.plans[0];
  const evidence = requested ?? analysis?.evidence.find(item => item.planId === plan.id);
  return { planId: plan.id, evidenceId: evidence?.id };
}

export const VIEWS = ['player', 'scenario', 'compare', 'brief', 'training', 'session'] as const;
export type View = typeof VIEWS[number];
export type SourceJump = { id: string | null };
export type IntakeDraft = { purpose: Purpose; messages: CoachMessage[]; value: string; board?: IntakeBoardDraft; submittedBoard?: IntakeBoardInput };

export function intakeTurnText(draft: IntakeDraft): string {
  if (draft.value.trim()) return draft.value.trim();
  if (draft.messages.length && JSON.stringify(intakeBoardInput(draft.board)) !== JSON.stringify(draft.submittedBoard)) {
    return 'I updated the starting board to answer your question. Use the latest positions and ball carrier.';
  }
  return '';
}
export const MOMENT_SOURCE_LABELS: Record<MomentInput['source'], string> = {
  match: 'Match', training: 'Training', unverified: 'Unverified source', illustrative: 'Illustrative',
};

export function readView(hash: string, saved?: string | null): View {
  const route = hash.slice(1) || saved;
  if (route === 'stress-test') return 'compare';
  // A new visitor has no hash and no saved view: open the situation input, not the player notebook.
  return VIEWS.find(view => view === route) ?? 'scenario';
}

export function restoreIntakes(saved: Record<string, IntakeDraft> | null, legacy: IntakeDraft | null, selected?: CoachCase): Record<string, IntakeDraft> {
  if (saved) return saved;
  if (!legacy) return {};
  const owner = selected && !selected.revisions.length ? selected.id : '';
  return { [owner]: legacy };
}

export function appendReconstruction(current: CoachCase, validated: CaseRevision, moment: ObservedMoment, messages: CoachMessage[]): CoachCase {
  if (current.revisions.length >= 200 || current.messages.length + messages.length > 1000) {
    throw new Error('This case has reached its version or conversation limit. Export it before starting a new case.');
  }
  const revision: CaseRevision = { ...validated, parentId: current.activeRevisionId || null, kind: 'what-if', sourceMomentId: moment.id, reconstruction: reconstructionOrigin(moment),
    label: `${RECONSTRUCTION_PREFIX}${moment.title}`, changes: ['Built a board with inferred positions for this observation.'] };
  return { ...current, activeRevisionId: revision.id, updatedAt: revision.createdAt,
    revisions: [...current.revisions, revision], messages: [...current.messages, ...messages.map(message => ({ ...message, revisionId: revision.id }))],
    development: saveMoment(current.development ?? emptyDevelopment(), { ...moment, revisionId: revision.id }) };
}

export function removeObservedSource(current: CoachCase, id: string): CoachCase {
  return { ...current, updatedAt: new Date().toISOString(), development: removeMoment(current.development ?? emptyDevelopment(), id),
    revisions: current.revisions.map(revision => {
      if (revision.sourceMomentId !== id) return revision;
      const { sourceMomentId: _source, ...retained } = revision;
      return retained;
    }) };
}

export function reconstructionSource(current: CoachCase, revision: CaseRevision): CaseRevision | undefined {
  for (let ancestor: CaseRevision | undefined = revision; ancestor; ancestor = current.revisions.find(item => item.id === ancestor?.parentId)) {
    if (ancestor.reconstruction || ancestor.sourceMomentId || ancestor.label.startsWith(RECONSTRUCTION_PREFIX)) return ancestor;
  }
}

export function currentPractice(revision: CaseRevision, resources: TrainingResources) {
  const training = revision.training;
  if (revision.needsProgramRefresh || !training || training.engineVersion !== ENGINE_VERSION) return undefined;
  const saved = training.resources;
  return saved.outfieldPlayers === resources.outfieldPlayers && saved.goalkeepers === resources.goalkeepers
    && saved.minutes === resources.minutes && saved.area === resources.area ? training : undefined;
}

export function coachingProgress(revision: CaseRevision | undefined, resources: TrainingResources, analysis?: CoachAnalysis) {
  const optionsReady = !!revision && !revision.needsProgramRefresh && (
    (analysis?.revisionId === revision.id && analysis.engineVersion === ENGINE_VERSION)
    || (revision.evidence?.revisionId === revision.id && revision.evidence.engineVersion === ENGINE_VERSION)
  );
  return {
    situationReady: !!revision,
    optionsReady,
    practiceReady: optionsReady && !!revision && !!currentPractice(revision, resources),
  };
}

export function createSaveQueue<T>(save: (value: T) => Promise<void>) {
  let previous = Promise.resolve();
  return (value: T) => {
    const next = previous.then(() => save(value));
    previous = next.catch(() => {});
    return next;
  };
}

export function trainingScene(scene: Scenario, setup: TrainingPlan['setup']): Scenario {
  return {
    ...scene,
    ball: setup.ball,
    focusId: setup.players.some(player => player.playerId === scene.focusId) ? scene.focusId : -1,
    players: setup.players.map(({ playerId, group, role, x, y }) => {
      const original = scene.players.find(player => player.id === playerId);
      return {
        id: playerId, number: original?.number ?? playerId, role, x, y,
        team: group === 'goalkeeper' ? original?.team ?? 'away' : group === 'defence' ? 'away' : 'home',
      };
    }),
  };
}
