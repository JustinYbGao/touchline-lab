import { describe, expect, it } from 'vitest';
import { fixture } from '../ai/fixtures';
import { simulatePlan } from '../ai/simulation';
import { buildCoachAnalysis } from './evidence';
import { validateBrief, validateTraining } from './validation';
import type { CoachConstraint, TrainingPlan } from './contracts';

const session = fixture();
const analysis = () => buildCoachAnalysis(session, [], 'version-1');
describe('coaching evidence', () => {
  it('binds representative, worst and counterexample evidence to exact replay conditions', () => {
    const result = analysis();
    expect(result.revisionId).toBe('version-1');
    expect(result.counters).toHaveLength(session.plans.length);
    expect(result.batch.runs).toBe(96);
    expect(new Set(result.evidence.map(e => e.id)).size).toBe(result.evidence.length);
    for (const e of result.evidence) {
      const trace = simulatePlan(session, session.plans.find(p => p.id === e.planId)!, e.condition);
      expect(trace.outcome).toBe(e.outcome);
      expect(trace.utility).toBe(e.utility);
      expect(trace.events).toEqual(e.events);
      expect(e.time).toBeGreaterThanOrEqual(0);
      expect(e.time).toBeLessThanOrEqual(trace.duration);
    }
  });
  it('excludes candidate instructions that violate a coach action restriction', () => {
    const constraint: CoachConstraint = { kind: 'avoid-action', playerId: 2, action: 'pass', x: null, y: null, text: 'Player 2 must not pass.' };
    const result = buildCoachAnalysis(session, [constraint], 'v1');
    expect(result.violations.some(v => v.planId === 'sequence')).toBe(true);
    expect(result.violations.some(v => v.planId === 'safe')).toBe(false);
    const brief = { headline: 'Play forward', verdict: 'conditional', summary: 'Test', recommendations: [{ planId: 'sequence', instruction: 'Pass', when: ['Open lane'], watchFor: ['Runner'], avoidWhen: [], tradeoff: 'Risk', fallbackPlanId: null, evidenceIds: ['sequence:representative'] }], questions: [] };
    expect(() => validateBrief(brief, session, result.evidence, ['sequence'])).toThrow(/constraint/i);
    brief.recommendations[0].evidenceIds = ['fabricated:run'];
    expect(() => validateBrief(brief, session, result.evidence)).toThrow(/evidence/i);
  });
});

const resources = { outfieldPlayers: 2, goalkeepers: 1, minutes: 10, area: 'Right half' };
function training(): TrainingPlan {
  return { title: 'Read the cover', objective: 'Look before the pass', setup: { area: 'Right half', equipment: ['Cones'], ball: { x: 20, y: 54 }, players: [
    { playerId: 2, group: 'attack', role: 'Ball carrier', x: 20, y: 54 },
    { playerId: 13, group: 'defence', role: 'Cover defender', x: 25, y: 52 },
    { playerId: 12, group: 'goalkeeper', role: 'Goalkeeper', x: 103, y: 34 },
  ] }, blocks: [{ title: 'Decision practice', minutes: 8, organization: 'Rotate after each turn', instructions: ['Read the defender'], coachCues: ['Scan'], endCondition: 'Shot or loss', reset: 'Return to cones' }],
    variations: [{ title: 'Close the lane', change: 'Defender starts inside', playerQuestion: 'What is open?', coachObservation: 'Did the player scan?', evidenceIds: ['sequence:representative', 'safe:counterexample'] }],
    observations: [{ category: 'observation', prompt: 'Scans before receiving' }, { category: 'decision', prompt: 'Names the open route' }, { category: 'execution', prompt: 'Pass reaches target' }] };
}
describe('usable practice resources', () => {
  it('accepts a reduced practice with source evidence but rejects excess time, duplicate and absent focus players', () => {
    const evidence = analysis().evidence;
    expect(validateTraining(training(), session, resources, evidence).setup.players).toHaveLength(3);
    const tooLong = training(); tooLong.blocks[0].minutes = 11;
    expect(() => validateTraining(tooLong, session, resources, evidence)).toThrow(/time/i);
    const duplicates = training(); duplicates.setup.players[1] = duplicates.setup.players[0];
    expect(() => validateTraining(duplicates, session, resources, evidence)).toThrow(/unique/i);
    const absent = training(); absent.setup.players[0].playerId = 3;
    expect(() => validateTraining(absent, session, resources, evidence)).toThrow(/focus/i);
    expect(() => validateTraining(training(), session, { ...resources, outfieldPlayers: 8 }, evidence)).toThrow(/exactly/i);
    const wrongBall = training(); wrongBall.setup.ball = { x: 100, y: 34 };
    expect(() => validateTraining(wrongBall, session, resources, evidence)).toThrow(/ball/i);
    const wrongHalf = training(); wrongHalf.setup.players[1].y = 20;
    expect(() => validateTraining(wrongHalf, session, resources, evidence)).toThrow(/half/i);
    const omitted = training(); omitted.variations[0].evidenceIds = ['sequence:representative'];
    expect(() => validateTraining(omitted, session, resources, evidence)).toThrow(/counterexample/i);
    expect(() => validateTraining(omitted, session, resources, evidence.filter(e => e.kind !== 'counterexample'))).not.toThrow();
  });
});
