import { describe, expect, it } from 'vitest';
import { fixture } from '../ai/fixtures';
import { branchConversation, createCase, createPlayerCase, movePlayer } from './case';
import { exportCase, importCase } from './storage';
import { appendExtracted, assessmentSummary, changeDevelopment, createReviewInput, developmentEvidence, developmentKey, emptyDevelopment, evidenceIds, illustrativeDevelopment, reviewScope, saveMoment, saveRepetition, sessionsCsv, startPractice } from './development';
import type { Development, DevelopmentReview, Repetition } from './development';
import { parseExtractedMoments, validateDevelopment, validateDevelopmentReview, validateReviewInput } from './development-schema';
import { ENGINE_VERSION, type TrainingPlan } from './contracts';
import { buildCoachAnalysis, evidenceManifest } from './evidence';

const meta = { provider: 'test', model: 'test', generatedAt: '2026-11-24', elapsedMs: 1, requestId: 'test' };
const practice: TrainingPlan = { title: 'Read the defender', objective: 'Choose from the cue', setup: { area: 'Right half', equipment: ['cones'], ball: { x: 80, y: 50 },
  players: [{ playerId: 2, group: 'attack', role: 'Winger', x: 80, y: 50 }, { playerId: 13, group: 'defence', role: 'Defender', x: 85, y: 50 }] },
  blocks: [{ title: 'Opposed decisions', minutes: 10, organization: '1v1', instructions: ['Play from the cue'], coachCues: ['Look up'], endCondition: 'Possession lost', reset: 'Return ball' }],
  variations: [{ title: 'Show outside', change: 'Block inside', playerQuestion: 'Where is space?', coachObservation: 'First look', evidenceIds: ['sequence:representative'] }],
  observations: [{ category: 'observation', prompt: 'Scan?' }, { category: 'decision', prompt: 'Choice?' }, { category: 'execution', prompt: 'Execution?' }] };
function withSession() {
  const c = createCase(fixture(), 'Observation test', 'match-preparation');
  c.revisions[0].training = { value: practice, meta, engineVersion: 'older-engine', resources: { outfieldPlayers: 2, goalkeepers: 0, minutes: 10, area: 'Right half' } };
  return { c, d: startPractice(emptyDevelopment(), c.revisions[0], 'Tuesday', 'baseline') };
}
const rep: Repetition = { id: 'rep-1', variation: 0, cue: 'Inside blocked', action: 'Pass', outcome: 'Underhit', note: '', scan: 'unknown', decision: 'appropriate', execution: 'unsuccessful' };
function review(d: Development): DevelopmentReview {
  return { headline: 'Investigate the cue', summary: 'Small observed sample', hypotheses: [{ title: 'Decision changes with the cue', category: 'decision', explanation: 'Compare the moments', supportIds: [d.moments[0].id], challengeIds: [d.moments[1].id], checkNext: 'Vary the defender' }], trainingFocus: ['Read pressure'], playerQuestion: 'What did you see?', limitations: ['Illustrative observations only'] };
}

describe('player evidence ledger', () => {
  it('starts and restores a player file before any hypothetical board exists', () => {
    const c = createPlayerCase();
    expect(c.revisions).toEqual([]);
    expect(branchConversation(c)).toEqual([]);
    expect(importCase(exportCase(c))).toEqual(c);
    const damaged = structuredClone(c); delete damaged.development;
    expect(() => importCase(exportCase(damaged))).toThrow(/version/);
  });
  it('keeps unknown assessments out of denominators and sources separate', () => {
    const counts = assessmentSummary([rep, { ...rep, scan: 'seen', decision: 'unknown', execution: 'successful' }]);
    expect(counts.scan).toEqual({ total: 2, assessed: 1, positive: 1, unknown: 1 });
    expect(counts.decision.assessed).toBe(1);
    expect(counts.execution.positive).toBe(1);
    const d = illustrativeDevelopment();
    expect(d.moments.every(m => m.source === 'illustrative')).toBe(true);
    expect(appendExtracted(emptyDevelopment(), [d.moments[0]]).moments[0].status).toBe('draft');
  });
  it('requires an exact note excerpt and valid time range from AI extraction', () => {
    const { id: _id, status: _status, revisionId: _rev, ...moment } = illustrativeDevelopment().moments[0];
    expect(parseExtractedMoments({ moments: [moment] }, moment.quote)).toEqual([moment]);
    expect(() => parseExtractedMoments({ moments: [{ ...moment, quote: 'An invented observation' }] }, moment.quote)).toThrow(/excerpt/i);
    expect(() => parseExtractedMoments({ moments: [{ ...moment, endSeconds: 2 }] }, moment.quote)).toThrow(/time/i);
  });
  it('preserves the named fictional source when re-extracting the illustrative notebook', () => {
    const d = illustrativeDevelopment();
    const { id: _id, status: _status, revisionId: _rev, ...moment } = d.moments[0];
    expect(d.notes).toMatch(/fictional/i);
    expect(d.notes).toContain(moment.sourceLabel);
    expect(parseExtractedMoments({ moments: [moment] }, d.notes)).toEqual([moment]);
    expect(() => parseExtractedMoments({ moments: [{ ...moment, source: 'match', sourceLabel: 'League match' }] }, d.notes)).toThrow(/illustrative source/);
  });
  it('preserves illustrative provenance across a contiguous marked excerpt', () => {
    const d = illustrativeDevelopment();
    const { id: _id, status: _status, revisionId: _rev, ...moment } = d.moments[0];
    const notes = d.notes.replaceAll('\n', '\r\n');
    const quote = `${moment.quote}\r\n${notes.split('\r\n')[1]}`;
    expect(parseExtractedMoments({ moments: [{ ...moment, quote }] }, notes)).toEqual([{ ...moment, quote }]);
    expect(() => parseExtractedMoments({ moments: [{ ...moment, quote, source: 'match', sourceLabel: 'League match' }] }, notes)).toThrow(/illustrative source/);
  });
  it('recognizes surviving legacy sample lines alongside coach additions', () => {
    const { id: _id, status: _status, revisionId: _rev, ...moment } = illustrativeDevelopment().moments[1];
    const original = `23:08 ${moment.quote}`;
    const coachLine = '45:10 In the league match, #7 stayed wide to receive.';
    const notes = `${original}\n${coachLine}`;
    const match = { ...moment, source: 'match', sourceLabel: 'League match' };
    expect(parseExtractedMoments({ moments: [moment] }, notes)).toEqual([moment]);
    expect(() => parseExtractedMoments({ moments: [match] }, notes)).toThrow(/illustrative source/);
    expect(parseExtractedMoments({ moments: [{ ...match, quote: coachLine }] }, notes)).toEqual([{ ...match, quote: coachLine }]);
    expect(() => parseExtractedMoments({ moments: [{ ...match, quote: notes }] }, notes)).toThrow(/one source/);
  });
  it('rejects invented and contradictory citations, and citations to drafts', () => {
    const d = illustrativeDevelopment();
    expect(validateDevelopmentReview(review(d), evidenceIds(d))).toEqual(review(d));
    const invalid = review(d); invalid.hypotheses[0].supportIds = ['invented'];
    expect(() => validateDevelopmentReview(invalid, evidenceIds(d))).toThrow(/evidence/i);
    invalid.hypotheses[0].supportIds = invalid.hypotheses[0].challengeIds;
    expect(() => validateDevelopmentReview(invalid, evidenceIds(d))).toThrow(/both/i);
    d.moments[0].status = 'draft';
    expect(() => validateDevelopmentReview(review(d), evidenceIds(d))).toThrow(/evidence/i);
  });
  it('invalidates reviews after assessment, profile or repetition changes', () => {
    const d = illustrativeDevelopment(); d.review = { value: review(d), meta, inputKey: developmentKey(d), scope: reviewScope(createReviewInput(d)) };
    expect(saveMoment(d, { ...d.moments[0], decision: 'appropriate' }).review).toBeUndefined();
    expect(changeDevelopment(d, { target: 'Different question' }).review).toBeUndefined();
    const stale = structuredClone(d); stale.moments[0].cue = 'Changed cue';
    expect(validateDevelopment(stale).review).toBeUndefined();
  });
  it('retains matching legacy reviews and removes stale ones while keeping the notebook', () => {
    const d = illustrativeDevelopment();
    d.review = { value: review(d), meta, inputKey: JSON.stringify(developmentEvidence(d)) };
    expect(validateDevelopment(d)).toEqual(d);
    d.moments[0].cue = 'Changed cue';
    expect(validateDevelopment(d)).toEqual({ ...d, review: undefined });
  });
  it('validates the saved review scope and invalidates changes to unexcerpted source text', () => {
    const d = illustrativeDevelopment();
    d.moments[0].quote = '觀'.repeat(1000);
    d.review = { value: review(d), meta, inputKey: developmentKey(d), scope: reviewScope(createReviewInput(d)) };
    expect(validateDevelopment(d)).toEqual(d);
    const stale = structuredClone(d); stale.moments[0].quote += 'edited';
    expect(validateDevelopment(stale).review).toBeUndefined();
    const wrongScope = structuredClone(d); wrongScope.review!.scope!.momentIds.reverse();
    expect(validateDevelopment(wrongScope).review).toBeUndefined();
  });
  it('freezes practice details and keeps prior repetitions after the source changes', () => {
    const { c, d } = withSession();
    const next = saveRepetition(d, d.sessions[0].id, rep);
    c.revisions[0].training!.value = { ...practice, title: 'New practice' };
    expect(next.sessions[0].practice.title).toBe('Read the defender');
    expect(next.sessions[0].reps[0]).toMatchObject(rep);
    expect(d.sessions[0].reps).toEqual([]);
    expect(() => saveRepetition(d, d.sessions[0].id, { ...rep, variation: 99 })).toThrow(/variation/);
  });
  it('uses global insertion order for recent reps, including when an older session is reopened', () => {
    const { c, d } = withSession();
    const firstSession = d.sessions[0].id;
    let value = saveRepetition(d, firstSession, { ...rep, id: 'oldest' });
    value = startPractice(value, c.revisions[0], 'Wednesday', 'transfer');
    const secondSession = value.sessions[1].id;
    for (let i = 0; i < 40; i++) value = saveRepetition(value, secondSession, { ...rep, id: `rep-${i}` });
    value = saveRepetition(value, firstSession, { ...rep, id: 'latest' });
    value = saveRepetition(value, firstSession, { ...rep, id: 'oldest', action: 'Amended' });
    const { repIds } = reviewScope(createReviewInput(value));
    expect(repIds).toEqual([...Array.from({ length: 39 }, (_, i) => `rep-${i + 1}`), 'latest']);
  });
  it('keeps a maximum-size legal notebook below the 512 KiB review request limit', () => {
    const { d } = withSession();
    // Three-byte CJK characters, and escaped control characters to exercise the JSON byte budget.
    for (const long of ['觀'.repeat(4000), '觀' + '\u0001'.repeat(3999)]) {
      const fields = { cue: long, action: long, outcome: long, scan: 'unknown', decision: 'appropriate', execution: 'unsuccessful' } as const;
      const base = d.sessions[0];
      const variation = { ...practice.variations[0], title: long, change: long, playerQuestion: long, coachObservation: long };
      const source = illustrativeDevelopment().moments[0];
      const id = (value: string) => `${value}${long}`.slice(0, 80);
      const notebook: Development = { ...d, player: long.slice(0, 300), target: long.slice(0, 300), notes: long.repeat(3),
        moments: Array.from({ length: 200 }, (_, i) => ({ ...source, ...fields, id: id(`m${i}`), title: long, sourceLabel: long, quote: long,
          revisionId: id('version'), status: i === 199 ? 'draft' : 'confirmed' })),
        sessions: Array.from({ length: 50 }, (_, i) => ({ ...base, id: id(`s${i}`), revisionId: id('version'), label: long.slice(0, 300), practice: { ...practice, variations: [variation] },
          reps: Array.from({ length: i < 10 ? 96 : 1 }, (_, j) => ({ ...rep, ...fields, id: id(`s${i}r${j}`), note: long })) })) };
      const input = createReviewInput(validateDevelopment(notebook));
      const request = JSON.stringify({ evidence: input });
      expect(new TextEncoder().encode(request).length).toBeLessThan(512 * 1024);
      expect(validateReviewInput(input)).toEqual(input);
      expect(reviewScope(input)).toMatchObject({ momentIds: Array.from({ length: 20 }, (_, i) => id(`m${i + 179}`)), momentsTotal: 199, repsTotal: 1000, excerpted: true });
      expect(reviewScope(input).repIds).toEqual(Array.from({ length: 40 }, (_, i) => id(`s${i + 10}r0`)));
      expect(input.sessions).toHaveLength(40);
      expect(request).not.toMatch(/"(?:notes|setup|blocks|practice|review|resources)":/);
    }
  });
  it('keeps a quote excerpt contiguous when its character limit would split an emoji', () => {
    const d = illustrativeDevelopment();
    d.moments[0].quote = `${'觀'.repeat(399)}🎥`;
    expect(createReviewInput(d).moments[0].quote).toBe('觀'.repeat(399));
  });
  it('round-trips new notebooks and old cases; rejects corrupted session references', () => {
    const { c, d } = withSession();
    c.development = saveRepetition(d, d.sessions[0].id, rep);
    expect(importCase(exportCase(c)).development).toEqual(c.development);
    delete c.development;
    expect(importCase(exportCase(c)).development).toBeUndefined();
    c.development = structuredClone(d); c.development.sessions[0].revisionId = 'missing';
    expect(() => importCase(exportCase(c))).toThrow(/version/i);
  });
  it.each(['participant', 'evidence'] as const)('rejects a fabricated frozen practice %s reference', field => {
    const { c, d } = withSession();
    c.development = d;
    const frozen = d.sessions[0].practice;
    if (field === 'participant') frozen.setup.players[1].playerId = 999999;
    else frozen.variations[0].evidenceIds = ['missing-simulation'];
    expect(() => importCase(exportCase(c))).toThrow(field === 'participant' ? /existing player IDs/ : /unknown evidence ID/i);
  });
  it.each([ENGINE_VERSION, 'older-engine'])('restores a frozen %s practice and repetitions across regeneration and a different active version', sourceEngine => {
    const { c } = withSession();
    const original = c.revisions[0];
    const analysis = buildCoachAnalysis(original.session, original.constraints, original.id);
    original.training!.engineVersion = sourceEngine;
    const counter = analysis.evidence.find(e => e.kind === 'counterexample');
    original.training!.value = structuredClone(practice);
    if (counter) original.training!.value.variations[0].evidenceIds = [counter.id];
    const d = startPractice(emptyDevelopment(), original, 'First practice');
    original.training!.engineVersion = ENGINE_VERSION;
    original.training!.value = { ...original.training!.value, title: 'Regenerated practice' };
    c.development = saveRepetition(d, d.sessions[0].id, rep);
    const moved = movePlayer(c, 2, { x: 24, y: 21 });
    const restored = importCase(exportCase(moved));
    expect(restored.development).toEqual(c.development);
    expect(restored.development!.sessions[0]).toMatchObject({ revisionId: original.id, engineVersion: sourceEngine,
      practice: { title: practice.title }, reps: [rep] });
  });
  it('preserves artifact-specific provenance and restores legacy sessions with no snapshot engine', () => {
    const { c, d } = withSession();
    const revision = c.revisions[0];
    const evidence = evidenceManifest(buildCoachAnalysis(revision.session, revision.constraints, revision.id));
    revision.evidence = { ...evidence, engineVersion: 'historical-analysis' };
    const previousExport = JSON.parse(exportCase({ ...c, development: saveRepetition(d, d.sessions[0].id, rep) }));
    previousExport.engineVersion = 'historical-exporter';
    delete previousExport.case.development.sessions[0].engineVersion;
    const restored = importCase(JSON.stringify(previousExport));
    expect(restored.revisions[0].evidence!.engineVersion).toBe('historical-analysis');
    expect(restored.revisions[0].training!.engineVersion).toBe('older-engine');
    expect(restored.development!.sessions[0].engineVersion).toBeUndefined();
    expect(restored.development!.sessions[0].reps[0]).toMatchObject(rep);
  });
  it('checks exact IDs against a matching historical manifest when one survives', () => {
    const { c, d } = withSession();
    const revision = c.revisions[0];
    const evidence = evidenceManifest(buildCoachAnalysis(revision.session, revision.constraints, revision.id));
    revision.evidence = { ...evidence, engineVersion: 'older-engine', evidence: evidence.evidence.filter(e => e.id !== 'safe:counterexample') };
    c.development = d;
    expect(importCase(exportCase(c)).development).toEqual(d);
    d.sessions[0].practice.variations[0].evidenceIds = ['safe:counterexample'];
    expect(() => importCase(exportCase(c))).toThrow(/unknown evidence ID/i);
  });
  it('exports spreadsheet-safe CSV with unknowns and source phase intact', () => {
    const { d } = withSession();
    const next = saveRepetition(d, d.sessions[0].id, { ...rep, note: '=HYPERLINK("bad")' });
    const csv = sessionsCsv(next);
    expect(csv).toContain('"baseline"');
    expect(csv).toContain('"unknown"');
    expect(csv).toContain('"\'=HYPERLINK(""bad"")"');
  });
  it('rejects duplicate evidence IDs, invalid statuses and over-budget practice snapshots', () => {
    const d = illustrativeDevelopment(); d.moments[1].id = d.moments[0].id;
    expect(() => validateDevelopment(d)).toThrow(/duplicate/i);
    const { d: s } = withSession(); s.sessions[0].practice.blocks[0].minutes = 11;
    expect(() => validateDevelopment(s)).toThrow(/minutes/i);
  });
});
