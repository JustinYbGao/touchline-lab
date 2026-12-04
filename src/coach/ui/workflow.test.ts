import { describe, expect, it, vi } from 'vitest';
import { fixture } from '../../ai/fixtures';
import { createCase, createPlayerCase, recordAnalysis } from '../case';
import { ENGINE_VERSION } from '../contracts';
import { illustrativeDevelopment } from '../development';
import { exportCase, importCase } from '../storage';
import { appendReconstruction, coachingProgress, createSaveQueue, currentPractice, effectiveSelection, readView, reconstructionSource, removeObservedSource, restoreIntakes, trainingScene, type IntakeDraft } from './workflow';
import { buildCoachAnalysis } from '../evidence';

it('discussion selects the visible default replay and resolves a cross-plan evidence link consistently', () => {
  const session = fixture(); const analysis = buildCoachAnalysis(session, [], 'v1');
  expect(effectiveSelection(session, analysis)).toEqual({ planId: session.plans[0].id, evidenceId: `${session.plans[0].id}:representative` });
  expect(effectiveSelection(session, analysis, { planId: 'sequence', evidenceId: 'safe:representative' })).toEqual({ planId: 'safe', evidenceId: 'safe:representative' });
});

describe('default plan selection', () => {
  it('opens on the revised option when a version stores a retest, but never overrides an explicit choice', () => {
    const session = fixture();
    expect(effectiveSelection(session, undefined, undefined).planId).toBe('sequence');
    expect(effectiveSelection(session, undefined, undefined, 'safe').planId).toBe('safe');
    expect(effectiveSelection(session, undefined, { planId: 'sequence' }, 'safe').planId).toBe('sequence');
    expect(effectiveSelection(session, undefined, undefined, 'missing').planId).toBe('sequence');
  });
});

describe('coach workflow routing', () => {
  it('opens old stress-test links in the evidence panel', () => {
    expect(readView('#stress-test')).toBe('compare');
  });

  it('uses the last view only when there is no explicit link', () => {
    expect(readView('', 'training')).toBe('training');
    expect(readView('#brief', 'training')).toBe('brief');
  });

  it('opens the situation input for a new visitor but keeps explicit and returning routes', () => {
    expect(readView('')).toBe('scenario');
    expect(readView('', null)).toBe('scenario');
    expect(readView('#unknown', 'player')).toBe('scenario');
    expect(readView('#player')).toBe('player');
    expect(readView('', 'compare')).toBe('compare');
  });

  it('opens the player file and session log by hash or saved view', () => {
    expect(readView('#player', 'scenario')).toBe('player');
    expect(readView('#session', 'player')).toBe('session');
    expect(readView('', 'player')).toBe('player');
    expect(readView('', 'session')).toBe('session');
  });

  it('starts at the situation input on a first visit and keeps the direct situation route', () => {
    expect(readView('')).toBe('scenario');
    expect(readView('#scenario')).toBe('scenario');
  });
});

it('restores an old clarification and typed reply to the selected evidence-only case', () => {
  const selected = createPlayerCase();
  const draft: IntakeDraft = { purpose: 'match-preparation', messages: [{ id: 'clarification', role: 'assistant', text: 'Where was the defender?', revisionId: null }], value: 'Near the touchline' };
  expect(restoreIntakes(null, draft, selected)).toEqual({ [selected.id]: draft });
  expect(restoreIntakes(null, draft, createCase(fixture(), 'Already has a board', 'match-preparation'))).toEqual({ '': draft });
  expect(restoreIntakes(null, draft, undefined)).toEqual({ '': draft });
  expect(restoreIntakes({}, draft, selected)).toEqual({});
});

it('allows the first confirmed observation to seed the first tactical revision', () => {
  const development = illustrativeDevelopment();
  const current = { ...createPlayerCase(), development };
  const moment = development.moments[0];
  const revision = createCase(fixture(), 'First observed decision', current.purpose).revisions[0];
  const updated = appendReconstruction(current, revision, moment, []);
  expect(updated.id).toBe(current.id);
  expect(updated.activeRevisionId).toBe(revision.id);
  expect(updated.revisions).toEqual([expect.objectContaining({ parentId: null, sourceMomentId: moment.id })]);
  expect(updated.development?.moments[0]).toEqual({ ...moment, revisionId: revision.id });
  expect(importCase(exportCase(updated))).toEqual(updated);
});

it('reconstructs a confirmed moment as a linked child without replacing the case or previous revision', () => {
  const current = createCase(fixture(), 'Starting situation', 'match-preparation');
  const development = illustrativeDevelopment();
  const moment = development.moments[0];
  const revision = createCase(fixture(), 'Reconstruct the observed moment', current.purpose).revisions[0];
  const response = { id: 'reply', role: 'assistant', text: 'Check the inferred positions before testing.', revisionId: null } as const;
  const updated = appendReconstruction({ ...current, development }, revision, moment, [response]);
  expect(updated.id).toBe(current.id);
  expect(updated.title).toBe(current.title);
  expect(updated.resources).toBe(current.resources);
  expect(updated.revisions[0]).toBe(current.revisions[0]);
  expect(updated.revisions[1]).toMatchObject({ id: updated.activeRevisionId, parentId: current.activeRevisionId, kind: 'what-if', sourceMomentId: moment.id });
  expect(updated.development?.moments[0]).toEqual({ ...moment, revisionId: updated.activeRevisionId });
  expect(updated.messages).toEqual([...current.messages, { ...response, revisionId: updated.activeRevisionId }]);
  const restored = importCase(exportCase(updated));
  expect(restored.development?.moments[0].revisionId).toBe(updated.activeRevisionId);
  const derived = { ...restored.revisions[0], id: 'board-correction', parentId: restored.revisions[1].id, label: 'Moved home #7', kind: 'manual' as const };
  expect(reconstructionSource(restored, derived)?.sourceMomentId).toBe(moment.id);
  expect(reconstructionSource(restored, restored.revisions[0])).toBeUndefined();
});

it('preserves the original illustrative source through card edits, deletion and descendant restore', () => {
  const development = illustrativeDevelopment();
  const current = { ...createPlayerCase(), development };
  const moment = development.moments[0];
  const revision = createCase(fixture(), 'Reconstruct the moment', current.purpose).revisions[0];
  const reconstructed = appendReconstruction(current, revision, moment, []);
  const child = { ...revision, id: 'manual-child', kind: 'manual' as const, parentId: revision.id };
  reconstructed.revisions.push(child);
  reconstructed.development!.moments[0] = { ...reconstructed.development!.moments[0], source: 'training', sourceLabel: 'New source', quote: 'Edited excerpt' };
  expect(importCase(exportCase(reconstructed))).toEqual(reconstructed);
  const restored = importCase(exportCase(removeObservedSource(reconstructed, moment.id)));
  const origin = reconstructionSource(restored, child);
  expect(origin?.sourceMomentId).toBeUndefined();
  expect(origin?.reconstruction).toEqual({ momentId: moment.id, source: 'illustrative', sourceLabel: moment.sourceLabel, quote: moment.quote });
});

it('allows multiple reconstructions of one card and rejects dangling or mismatched source links', () => {
  const development = illustrativeDevelopment();
  const current = { ...createPlayerCase(), development };
  const moment = development.moments[0];
  const add = (value: typeof current) => appendReconstruction(value, createCase(fixture(), 'Decision', current.purpose).revisions[0], moment, []) as typeof current;
  const first = add(current);
  const second = add(first);
  expect(importCase(exportCase(second))).toEqual(second);
  const wrong = structuredClone(second); wrong.development.moments[0].revisionId = first.activeRevisionId;
  expect(() => importCase(exportCase(wrong))).toThrow(/source moment|reconstruction/i);
  const dangling = structuredClone(second); dangling.development.moments.shift();
  expect(() => importCase(exportCase(dangling))).toThrow(/source moment|reconstruction/i);
  const mismatched = structuredClone(second);
  mismatched.revisions[1].reconstruction = { ...mismatched.revisions[1].reconstruction!, momentId: development.moments[1].id };
  expect(() => importCase(exportCase(mismatched))).toThrow(/source moment|reconstruction/i);
  const malformed = structuredClone(second);
  malformed.revisions[1].reconstruction = { ...malformed.revisions[1].reconstruction!, quote: '' };
  expect(() => importCase(exportCase(malformed))).toThrow(/reconstruction/i);
  const detachedWithCard = structuredClone(second); delete detachedWithCard.revisions[0].sourceMomentId;
  expect(() => importCase(exportCase(detachedWithCard))).toThrow(/source moment|reconstruction/i);
});

it('upgrades a legacy reconstruction with a surviving source and retains legacy detached boards', () => {
  const development = illustrativeDevelopment();
  const current = { ...createPlayerCase(), development };
  const moment = development.moments[0];
  const revision = createCase(fixture(), 'Legacy reconstruction', current.purpose).revisions[0];
  const legacy = appendReconstruction(current, revision, moment, []);
  delete legacy.revisions[0].reconstruction;
  expect(importCase(exportCase(legacy)).revisions[0].reconstruction).toMatchObject({ source: 'illustrative', quote: moment.quote });
  const detached = importCase(exportCase(removeObservedSource(legacy, moment.id)));
  expect(reconstructionSource(detached, detached.revisions[0])?.label).toContain(moment.title);
});

it('offers a field session only for a current practice with matching resources', () => {
  const current = createCase(fixture(), 'Starting situation', 'match-preparation');
  const resources = current.resources;
  const generated = {
    ...current.revisions[0], training: { engineVersion: ENGINE_VERSION, resources: { ...resources },
      value: { title: 'Recognise the cover', objective: 'React to a second defender', setup: { area: 'Right channel', equipment: [],
        ball: { x: 88, y: 57 }, players: [] }, blocks: [], variations: [], observations: [] },
      meta: { provider: 'test', model: 'test', elapsedMs: 10, generatedAt: '2026-11-24', requestId: 'training' } },
  };
  expect(currentPractice(generated, resources)).toBe(generated.training);
  expect(currentPractice(generated, { ...resources, minutes: resources.minutes + 1 })).toBeUndefined();
  expect(currentPractice({ ...generated, needsProgramRefresh: true }, resources)).toBeUndefined();
  expect(currentPractice({ ...generated, training: { ...generated.training, engineVersion: 'older-engine' } }, resources)).toBeUndefined();
  const analysis = buildCoachAnalysis(generated.session, [], generated.id);
  expect(coachingProgress(generated, resources).practiceReady).toBe(false);
  expect(coachingProgress(generated, resources, analysis).practiceReady).toBe(true);
  expect(coachingProgress(generated, { ...resources, minutes: resources.minutes + 1 }, analysis).practiceReady).toBe(false);
});

it('offers the next coaching stage only after the active situation has current evidence', () => {
  const current = createCase(fixture(), 'A winger decision', 'match-preparation');
  const revision = current.revisions[0];
  expect(coachingProgress(undefined, current.resources)).toEqual({ situationReady: false, optionsReady: false, practiceReady: false });
  expect(coachingProgress(revision, current.resources)).toEqual({ situationReady: true, optionsReady: false, practiceReady: false });
  const analysis = buildCoachAnalysis(revision.session, [], revision.id);
  expect(coachingProgress(revision, current.resources, analysis).optionsReady).toBe(true);
  expect(coachingProgress(revision, current.resources, { ...analysis, revisionId: 'another-situation' }).optionsReady).toBe(false);
  expect(coachingProgress(revision, current.resources, { ...analysis, engineVersion: 'old-engine' }).optionsReady).toBe(false);
  expect(coachingProgress({ ...revision, needsProgramRefresh: true }, current.resources, analysis).optionsReady).toBe(false);
});

it('restores workflow readiness from saved evidence without presenting stale results as ready', () => {
  const current = createCase(fixture(), 'Saved decision', 'match-preparation');
  const revision = current.revisions[0];
  const analysis = buildCoachAnalysis(revision.session, [], revision.id);
  const saved = recordAnalysis(current, analysis).revisions[0];
  expect(coachingProgress(saved, current.resources).optionsReady).toBe(true);
  expect(coachingProgress({ ...saved, evidence: { ...saved.evidence!, engineVersion: 'old-engine' } }, current.resources).optionsReady).toBe(false);
  expect(coachingProgress({ ...saved, needsProgramRefresh: true }, current.resources).optionsReady).toBe(false);
});

describe('coach case saves', () => {
  it('finishes one write before starting the next write', async () => {
    let finishFirst!: () => void;
    const save = vi.fn()
      .mockImplementationOnce(() => new Promise<void>(resolve => { finishFirst = resolve; }))
      .mockResolvedValue(undefined);
    const enqueue = createSaveQueue(save);
    const first = enqueue('first version');
    const second = enqueue('next version');
    await Promise.resolve();
    expect(save.mock.calls).toEqual([['first version']]);
    finishFirst();
    await Promise.all([first, second]);
    expect(save.mock.calls).toEqual([['first version'], ['next version']]);
  });

  it('continues writing after an earlier write fails', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('storage error')).mockResolvedValue(undefined);
    const enqueue = createSaveQueue(save);
    const first = enqueue('first version');
    const second = enqueue('next version');
    await expect(first).rejects.toThrow('storage error');
    await expect(second).resolves.toBeUndefined();
    expect(save).toHaveBeenLastCalledWith('next version');
  });
});

describe('training setup diagram', () => {
  it('draws exactly the model-selected participants with their practice positions and roles', () => {
    const session = fixture();
    const scene = trainingScene(session.scene, {
      area: 'Box and wing', equipment: [], ball: { x: 80, y: 51 },
      players: [
        { playerId: 2, group: 'attack', role: 'Wide receiver', x: 80, y: 50 },
        { playerId: 4, group: 'defence', role: 'Block inside', x: 83, y: 48 },
        { playerId: 12, group: 'goalkeeper', role: 'Protect the goal', x: 103, y: 34 },
      ],
    });
    expect(scene.players.map(({ id, team, role, x, y }) => [id, team, role, x, y])).toEqual([
      [2, 'home', 'Wide receiver', 80, 50], [4, 'away', 'Block inside', 83, 48], [12, 'away', 'Protect the goal', 103, 34],
    ]);
    expect(scene.ball).toEqual({ x: 80, y: 51 });
    expect(session.scene.players).toHaveLength(22);
  });
});
