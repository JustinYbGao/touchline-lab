import { describe, expect, it } from 'vitest';
import { fixture } from '../ai/fixtures';
import { activeRevision, applyUpdate, branchConversation, createCase, movePlayer, selectRevision, setArtifacts, setResources } from './case';
import { parseIntake, parseUpdate, validateTraining } from './validation';
import { parseSession } from '../ai/validation';
import { exportCase, importCase, restoreCases } from './storage';
import { buildCoachAnalysis } from './evidence';
import { ENGINE_VERSION } from './contracts';
import type { ModelMeta } from '../ai/contracts';
import type { SessionPatch, UpdateReply } from './contracts';
import liveExport from '../../docs/kiro-handoff/review-evidence/review-2026-11-29-live-case.json';

const meta: ModelMeta = { provider: 'test', model: 'test', generatedAt: '2026-11-22', elapsedMs: 1, requestId: 'test' };
const emptyPatch = (): SessionPatch => ({ players: [], ball: null, focusId: null, facts: [], addFacts: [], assumptions: [], addAssumptions: [], plans: [], opponents: [], constraints: null });
const reply = (patch: SessionPatch): UpdateReply => ({ kind: 'correction', message: 'Corrected the defender.', questions: [], patch, meta });

describe('coach case corrections', () => {
  it('patches only specified facts and programs, retaining all player identities and prior revision', () => {
    const session = fixture(); session.facts = ['Winger habitually cuts inside.', 'The midfielder doubles the winger.'];
    const original = createCase(session, 'Coach observation', 'half-time-adjustment');
    const changed = structuredClone(session.opponents[0]); changed.summary = 'Screen the return pass.';
    const next = applyUpdate(original, reply({ ...emptyPatch(), facts: [{ index: 1, text: 'The midfielder screens the return pass.' }], opponents: [changed] }), 'Only change the midfielder.');
    expect(activeRevision(next).session.scene).toEqual(session.scene);
    expect(activeRevision(next).session.plans).toEqual(session.plans);
    expect(activeRevision(next).session.facts).toEqual(['Winger habitually cuts inside.', 'The midfielder screens the return pass.']);
    expect(next.revisions).toHaveLength(2);
    expect(activeRevision(selectRevision(next, original.activeRevisionId)).session).toEqual(session);
    expect(activeRevision(original).session.opponents[0].summary).not.toBe(changed.summary);
    expect(activeRevision(next).needsProgramRefresh).toBe(true);
  });
  it('refuses unknown players, programs, stale fact indices and destructive/extra model patch fields', () => {
    const session = fixture(); const current = createCase(session, 'prompt', 'match-preparation');
    expect(() => applyUpdate(current, reply({ ...emptyPatch(), players: [{ id: 9999, x: 60, y: 30 }] }), 'move')).toThrow(/player/i);
    expect(() => applyUpdate(current, reply({ ...emptyPatch(), facts: [{ index: 12, text: 'replace' }] }), 'edit')).toThrow(/index/i);
    expect(() => parseUpdate({ ...reply(emptyPatch()), meta: undefined, extra: true }, activeRevision(current))).toThrow();
  });
  it('does not confuse renamed steps or JSON key order with a changed defensive assignment', () => {
    const session = fixture();
    const current = createCase(session, 'prompt', 'match-preparation');
    const opponent = structuredClone(session.opponents[0]);
    opponent.steps = opponent.steps.map(s => Object.fromEntries(Object.entries({ ...s, id: `${s.id}-renamed` }).reverse()) as unknown as typeof s);
    const next = applyUpdate(current, reply({ ...emptyPatch(), facts: [{ index: 0, text: 'Midfielder screens the return pass.' }], opponents: [opponent] }), 'Change the assignment.');
    expect(activeRevision(next).needsProgramRefresh).toBe(true);
  });
  it('Undo removes the undone instruction and response from the active conversation', () => {
    const current = createCase(fixture(), 'Original situation', 'match-preparation');
    const next = applyUpdate(current, reply({ ...emptyPatch(), addFacts: ['Hypothetical overlap'] }), 'Try an overlap');
    expect(branchConversation(next).some(m => m.text === 'Try an overlap')).toBe(true);
    const undone = selectRevision(next, current.activeRevisionId);
    expect(branchConversation(undone).map(m => m.text)).toEqual(['Original situation']);
    expect(undone.messages).toHaveLength(3);
    const earlySaved = structuredClone(undone); earlySaved.messages[1].revisionId = current.activeRevisionId;
    expect(branchConversation(earlySaved).map(m => m.text)).toEqual(['Original situation']);
  });
  it('retains a valid coach candidate while keeping the legacy two-plan format strict', () => {
    const session = fixture();
    session.scene.players.forEach(player => { player.vx = 0; player.vy = 0; });
    session.plans[1].steps[0].actorId = 9999;
    const parsed = parseIntake({ message: 'Draft', questions: [], session, constraints: [], resources: null });
    expect(parsed.session!.plans).toHaveLength(1);
    expect(parsed.session!.limitations.at(-1)).toContain('excluded');
    expect(() => parseSession(parsed.session)).toThrow();
    expect(createCase(parsed.session!, 'prompt', 'match-preparation').revisions[0].session.plans).toHaveLength(1);
  });
  it('moves the carrier with the ball, leaves the original unchanged and marks programs stale', () => {
    const current = createCase(fixture(), 'prompt', 'match-preparation');
    const before = activeRevision(current);
    const next = movePlayer(current, before.session.scene.focusId, { x: 65, y: 20 });
    expect(activeRevision(next).session.scene.ball).toEqual({ x: 65, y: 20 });
    expect(activeRevision(next).needsProgramRefresh).toBe(true);
    expect(before.session.scene.ball).not.toEqual({ x: 65, y: 20 });
  });
  it('changing training resources invalidates only training; notes and brief remain', () => {
    const current = setArtifacts(createCase(fixture(), 'prompt', 'match-preparation'), { coachNote: 'Scan the runner first.', reviewed: true });
    const next = setResources(current, { outfieldPlayers: 6, goalkeepers: 1, minutes: 12, area: 'Right third' });
    expect(next.activeRevisionId).toBe(current.activeRevisionId);
    expect(activeRevision(next).coachNote).toBe('Scan the runner first.');
    expect(next.resources.minutes).toBe(12);
  });
  it('round-trips versions and rejects damaged imports without replacing the current case', () => {
    const current = createCase(fixture(), 'prompt', 'match-preparation');
    const saved = exportCase(current);
    expect(importCase(saved)).toEqual(current);
    const bad = JSON.parse(saved); bad.case.revisions[0].session.scene.players.pop();
    expect(() => importCase(JSON.stringify(bad))).toThrow();
    const warnings: string[] = [];
    expect(restoreCases([{ id: 'damaged', json: JSON.stringify(bad) }, { id: current.id, json: saved }], warning => warnings.push(warning))).toEqual([current]);
    expect(warnings[0]).toContain('preserved');
  });
  it('rejects imported fabricated current evidence and preserves explicit non-default resources', () => {
    const resources = { outfieldPlayers: 6, goalkeepers: 0, minutes: 10, area: 'Left half' };
    const current = createCase(fixture(), 'prompt', 'match-preparation', { resources });
    expect(current.resources).toEqual(resources);
    const revision = activeRevision(current);
    const analysis = buildCoachAnalysis(revision.session, [], revision.id);
    const badBrief = setArtifacts(current, { brief: { engineVersion: ENGINE_VERSION, meta, value: { headline: 'Fake', verdict: 'conditional', summary: 'Fake', recommendations: [{ planId: 'ghost', instruction: 'Fake', when: ['Fake'], watchFor: ['Fake'], avoidWhen: [], tradeoff: 'Fake', fallbackPlanId: null, evidenceIds: [analysis.evidence[0].id] }], questions: [] } } });
    expect(() => importCase(exportCase(badBrief))).toThrow(/unknown plan/i);
    const raw = JSON.parse(exportCase(current)); raw.case.revisions[0].coachNote = { not: 'text' };
    expect(() => importCase(JSON.stringify(raw))).toThrow(/note/i);
    delete raw.case.revisions[0].coachNote;
    raw.case.revisions[0].meta = { ...meta, usage: { inputTokens: {}, outputTokens: 1, cachedInputTokens: 0, reasoningTokens: 0, requests: 1 } };
    expect(() => importCase(JSON.stringify(raw))).toThrow(/usage/i);
  });
});

describe('training resource checks', () => {
  it('rejects a practice using the wrong number of players or missing the focus player', () => {
    expect(() => validateTraining({ setup: { players: [] } }, fixture(), { outfieldPlayers: 8, goalkeepers: 1, minutes: 15, area: 'Right half' }, [])).toThrow();
  });
});

describe('model attempt metadata (optional, added for latency work)', () => {
  const withMeta = (m: object) => { const c = createCase(fixture(), 'prompt', 'match-preparation', { meta: { ...meta, ...m } as ModelMeta }); return exportCase(c); };
  it('a case without attempts still imports, and a recorded live export from before the field existed still imports', () => {
    expect(importCase(withMeta({}))).toBeTruthy();
    const imported = importCase(JSON.stringify(liveExport));
    expect(imported.revisions[0].meta?.attempts).toBeUndefined();
    expect(imported.revisions[0].meta?.usage?.requests).toBe(2);
  });
  it('valid attempts round-trip unchanged', () => {
    const attempts = [{ mode: 'fast', ms: 41000, finishReason: 'length', correction: 'truncated' }, { mode: 'reasoning', ms: 90000, finishReason: 'stop' }];
    expect(importCase(withMeta({ attempts })).revisions[0].meta?.attempts).toEqual(attempts);
  });
  it('malformed attempts are refused, not repaired or dropped', () => {
    for (const attempts of [[], [{}, {}, {}], [{ mode: 'turbo', ms: 1 }], [{ mode: 'fast', ms: -1 }], [{ mode: 'fast', ms: 1, correction: 'because' }], 'x']) {
      expect(() => importCase(withMeta({ attempts }))).toThrow(/model attempt/i);
    }
  });
});
