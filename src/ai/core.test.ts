import { describe, expect, it } from 'vitest';
import { fixture, nominal, plan, step } from './fixtures';
import { analyzeSession, findPlanCounterexample } from './experiment';
import { REVISION_SCHEMA, SESSION_SCHEMA } from './schema';
import { simulatePlan } from './simulation';
import { parseRevision, parseSession, validatePlan } from './validation';

describe('AI plan validation', () => {
  it('exposes closed schemas for the model request and accepts a valid live session', () => {
    expect(SESSION_SCHEMA).toMatchObject({ type: 'object', additionalProperties: false,
      required: expect.arrayContaining(['scene', 'plans', 'opponents']) });
    expect(REVISION_SCHEMA).toMatchObject({ type: 'object', additionalProperties: false,
      required: expect.arrayContaining(['plan', 'changes', 'explanation']) });
    const session = fixture();
    expect(parseSession(session)).toEqual(session);
    const revision = { plan: session.plans[0], changes: ['Try two passes'], explanation: 'test' };
    expect(parseRevision(revision, session.scene)).toEqual(revision);
  });

  it('rejects pitch bounds and an inconsistent initial ball owner', () => {
    const session = fixture();
    session.scene.players[0].y = 68.01;
    expect(() => parseSession(session)).toThrow(/players\[0\]\.y/);
    session.scene.players[0].y = 34;
    session.scene.ball.x += 5;
    expect(() => parseSession(session)).toThrow(/focusId/);
  });

  it('requires 22 distinct players with one goalkeeper per team', () => {
    const session = fixture();
    session.scene.players[1].id = session.scene.players[0].id;
    expect(() => parseSession(session)).toThrow(/unique/);
    session.scene.players[1].id = 2;
    session.scene.players[1].role = 'GK';
    expect(() => parseSession(session)).toThrow(/goalkeeper/);
  });

  it('rejects cross-team actors and invalid direct recipient IDs', () => {
    const session = fixture();
    session.plans[0].steps[0].actorId = 13;
    expect(() => parseSession(session)).toThrow(/actorId/);
    session.plans[0].steps[0].actorId = 2;
    session.plans[0].steps[0].targetId = 99;
    expect(() => parseSession(session)).toThrow(/targetId/);
    session.plans[0].steps[0].targetId = 12;
    expect(() => parseSession(session)).toThrow(/targetId/);
  });

  it('rejects unknown and cyclic step dependencies', () => {
    const session = fixture();
    session.plans[0].steps[0].after = 'missing';
    expect(() => parseSession(session)).toThrow(/after/);
    session.plans[0].steps[0].after = 'second';
    expect(() => parseSession(session)).toThrow(/cycle/);
  });

  it('rejects actions this episode cannot execute and invalid time bounds', () => {
    const { scene } = fixture();
    expect(() => validatePlan(plan('away-shot', step('shot', 13, 'shoot')), scene, 'away')).toThrow(/kind/);
    expect(() => validatePlan(plan('home-mark', step('mark', 2, 'mark', { targetId: 13 })), scene, 'home')).toThrow(/kind/);
    expect(() => validatePlan(plan('long', step('move', 2, 'move', { end: 10.01 })), scene, 'home')).toThrow(/end/);
  });
});

describe('numerical step execution', () => {
  it('carries ownership through two dependent passes', () => {
    const session = fixture();
    const result = simulatePlan(session, session.plans[0], nominal);
    expect(result.events.filter(e => e.type === 'pass').map(e => e.playerId)).toEqual([2, 3]);
    expect(result.events.filter(e => e.type === 'receive').map(e => e.playerId)).toEqual([3, 4]);
    expect(result.frames.at(-1)?.ownerId).toBe(4);
    expect(result.outcome).toBe('retained');
  });

  it('resolves a tackle after reception before the next dependent pass', () => {
    const session = fixture();
    Object.assign(session.scene.players.find(p => p.id === 3)!, { x: 21.2, y: 20, vx: 0, vy: 7.2 });
    Object.assign(session.scene.players.find(p => p.id === 13)!, { x: 21.2, y: 21.6 });
    Object.assign(session.scene.players.find(p => p.id === 4)!, { x: 35, y: 20.72 });
    const chain = plan('under-pressure',
      step('first', 2, 'pass', { target: { x: 21.2, y: 20 }, targetId: 3 }),
      step('run', 3, 'move', { target: { x: 21.2, y: 30 } }),
      step('second', 3, 'pass', { target: { x: 35, y: 20.72 }, targetId: 4, after: 'first' }),
    );

    const rollout = simulatePlan(session, chain, nominal);
    const [receive, tackle] = rollout.events.filter(e => e.type === 'receive' || e.type === 'tackle');
    expect(receive).toMatchObject({ type: 'receive', playerId: 3 });
    expect(tackle).toMatchObject({ type: 'tackle', playerId: 13 });
    expect(tackle.time).toBeGreaterThan(receive.time);
    expect(tackle.time).toBeLessThan(0.1);
    expect(rollout.events.filter(e => e.type === 'pass').map(e => e.playerId)).toEqual([2]);
    expect(rollout).toMatchObject({ outcome: 'intercepted', turnover: true });

    const lateReaction = simulatePlan(session, chain, { ...nominal, reaction: 0.1 });
    expect(lateReaction.events.filter(e => e.type === 'pass').map(e => e.playerId)).toEqual([2, 3]);
  });

  it('executes only the branch whose guard sees the current opponent distance', () => {
    const session = fixture();
    const guarded = plan('branch', step('far', 2, 'pass', {
      target: { x: 30, y: 20 }, targetId: 3, condition: 'opponent_far', radius: 4,
    }), step('near', 2, 'pass', {
      target: { x: 39, y: 20 }, targetId: 4, condition: 'opponent_near', radius: 4,
    }));
    const receives = () => simulatePlan(session, guarded, nominal).events.find(e => e.type === 'receive')?.playerId;
    expect(receives()).toBe(3);
    session.scene.players.find(p => p.id === 13)!.x = 20;
    expect(receives()).toBe(4);
  });

  it('waits for a moving opponent to satisfy a still-pending guard', () => {
    const session = fixture();
    Object.assign(session.scene.players.find(p => p.id === 13)!, { x: 20, y: 25 });
    const guarded = plan('wait', step('when-close', 2, 'pass', {
      target: { x: 30, y: 20 }, targetId: 3, condition: 'opponent_near', radius: 3,
    }));
    const standing = simulatePlan(session, guarded, nominal);
    const pressing = simulatePlan(session, guarded, { ...nominal, opponentId: 'hunt' });
    expect(standing.events.some(e => e.type === 'pass')).toBe(false);
    const pass = pressing.events.find(e => e.type === 'pass');
    expect(pass?.time).toBeGreaterThan(0);
    const frame = pressing.frames.find(f => f.time === pass?.time);
    expect(frame?.players.find(p => p.id === 13)!.y).toBeLessThanOrEqual(23);
  });

  it('holds players without commands and caps acceleration for a commanded runner', () => {
    const session = fixture();
    const uncommanded = session.scene.players.find(p => p.id === 4)!;
    uncommanded.vx = 6;
    const movement = plan('move-other', step('run', 3, 'move', { target: { x: 70, y: 20 }, end: 4 }));
    const rollout = simulatePlan(session, movement, nominal);
    expect(rollout.frames.map(f => f.players.find(p => p.id === 4)?.x)).toEqual(
      Array(rollout.frames.length).fill(uncommanded.x),
    );
    const speeds = rollout.frames.map(f => f.players.find(p => p.id === 3)?.vx ?? 0);
    expect(speeds.at(-1)).toBeCloseTo(7.2);
    for (let i = 1; i < speeds.length; i++) expect(Math.abs(speeds[i] - speeds[i - 1])).toBeLessThanOrEqual(0.46501);
  });

  it('tracks the ball differently from holding a defender in place', () => {
    const session = fixture();
    const p = session.plans[1];
    const held = simulatePlan(session, p, nominal);
    const pressed = simulatePlan(session, p, { ...nominal, opponentId: 'hunt' });
    const defender = (result: typeof held) => result.frames.at(-1)?.players.find(q => q.id === 13)?.x;
    expect(defender(pressed)).toBeLessThan(defender(held)! - 1);
    expect(pressed.outcome).toBe('intercepted');
  });

  it('marks beside a stationary opponent without converging on their centre', () => {
    const session = fixture();
    const attacker = session.scene.players.find(p => p.id === 4)!;
    Object.assign(session.scene.players.find(p => p.id === 13)!, { x: attacker.x + 8, y: attacker.y });
    session.opponents[0] = plan('watch', step('mark-forward', 13, 'mark', { targetId: 4, end: 8 }));
    const rollout = simulatePlan(session, plan('wait', step('hold-ball', 2, 'hold', { end: 8 })), nominal);
    const gaps = rollout.frames.map(frame => {
      expect(new Set(frame.players.map(player => player.id)).size).toBe(22);
      const defender = frame.players.find(p => p.id === 13)!;
      return Math.hypot(defender.x - attacker.x, defender.y - attacker.y);
    });
    expect(Math.min(...gaps)).toBeGreaterThan(0.6);
    expect(gaps.at(-1)).toBeGreaterThan(1);
    expect(gaps.at(-1)).toBeLessThan(1.5);
  });

  it('separates an initially coincident marking pair at the pitch boundary', () => {
    const session = fixture();
    for (const id of [4, 13]) Object.assign(session.scene.players.find(p => p.id === id)!, { x: 105, y: 68 });
    session.opponents[0] = plan('watch', step('mark-forward', 13, 'mark', { targetId: 4, end: 4 }));
    const rollout = simulatePlan(session, plan('wait', step('hold-ball', 2, 'hold', { end: 4 })), nominal);
    const defender = rollout.frames.at(-1)!.players.find(p => p.id === 13)!;
    expect(Math.hypot(defender.x - 105, defender.y - 68)).toBeGreaterThan(1);
    for (const frame of rollout.frames) for (const player of frame.players) {
      expect(player.x).toBeGreaterThanOrEqual(0);
      expect(player.x).toBeLessThanOrEqual(105);
      expect(player.y).toBeGreaterThanOrEqual(0);
      expect(player.y).toBeLessThanOrEqual(68);
    }
  });

  it('sweeps interception against a moving opponent between sampled positions', () => {
    const session = fixture();
    Object.assign(session.scene.players.find(p => p.id === 13)!, { x: 20.78, y: 20.59, vy: 5 });
    session.opponents[1] = plan('hunt', step('sweep', 13, 'move', { target: { x: 20.78, y: 29 } }));
    const rollout = simulatePlan(session, session.plans[0], { ...nominal, opponentId: 'hunt' });
    const [start, next] = rollout.frames;
    const defender = next.players.find(p => p.id === 13)!;
    expect(Math.hypot(start.ball.x - 20.78, start.ball.y - 20.59)).toBeGreaterThan(0.8);
    expect(defender.y - start.ball.y).toBeGreaterThan(0.8);
    expect(Math.hypot(22.2 - defender.x, 20 - defender.y)).toBeGreaterThan(0.8);
    expect(rollout.events.find(e => e.type === 'interception')?.playerId).toBe(13);
    expect(next.ball.x).toBeLessThan(22.2);
  });

  it('checks direct recipients for offside at pass release', () => {
    const session = fixture();
    Object.assign(session.scene.players.find(p => p.id === 3)!, { x: 90 });
    const direct = plan('direct', step('long', 2, 'pass', { targetId: 3, target: { x: 90, y: 20 } }));
    const rollout = simulatePlan(session, direct, nominal);
    expect(rollout.events.find(e => e.type === 'offside')?.playerId).toBe(3);
    expect(rollout.outcome).toBe('intercepted');
  });

  it('reports out when an errant ground pass exits the touchline before reception', () => {
    const session = fixture();
    for (const id of [2, 3]) Object.assign(session.scene.players.find(p => p.id === id)!, { x: 20, y: id === 2 ? 2 : 8 });
    session.scene.ball = { x: 20, y: 2 };
    const angled = plan('angled', step('touchline', 2, 'pass', { target: { x: 30, y: 0 }, targetId: 3 }));
    const rollout = simulatePlan(session, angled, { ...nominal, passError: -1 });
    expect(rollout.outcome).toBe('out');
    expect(rollout.frames.at(-1)?.ball.y).toBe(0);
  });

  it('replays the same condition exactly without mutating the scene or programs', () => {
    const session = fixture();
    const before = structuredClone(session);
    const rollout = simulatePlan(session, session.plans[0], nominal);
    expect(simulatePlan(session, session.plans[0], nominal)).toEqual(rollout);
    expect(rollout.frames.length).toBeGreaterThan(2);
    expect(simulatePlan(session, session.plans[0], nominal, false)).toMatchObject({
      frames: [], utility: rollout.utility, outcome: rollout.outcome,
    });
    expect(session).toEqual(before);
  });
});

describe('common experiments and evidence', () => {
  it('uses one seeded condition pool for all plans and reports actual per-opponent scores', () => {
    const session = fixture();
    const options = { seed: 312, samplesPerOpponent: 6 };
    const search = analyzeSession(session, options);
    expect(analyzeSession(session, options).conditions).toEqual(search.conditions);
    expect(search.runs).toBe(24);
    expect(new Set(search.conditions.map(c => c.opponentId))).toEqual(new Set(['watch', 'hunt']));
    for (const result of search.results) {
      for (const opponent of result.byOpponent) {
        const common = search.conditions.filter(c => c.opponentId === opponent.id);
        const utility = common.reduce((sum, c) => sum + simulatePlan(session, result.plan, c, false).utility, 0);
        expect(opponent.samples).toBe(6);
        expect(opponent.score).toBeCloseTo(utility / 6);
      }
    }
  });

  it('replays shrunk evidence and observes real harm or an advantage under the identical condition', () => {
    const session = fixture();
    session.scene.players.find(p => p.id === 13)!.y = 20.95;
    const batch = analyzeSession(session, { seed: 3, samplesPerOpponent: 4 });
    const evidence = findPlanCounterexample(session, 'sequence', batch);
    expect(evidence.found).toBe(true);
    expect(evidence.path).toBeTruthy();
    expect(evidence.numRuns).toBeLessThanOrEqual(128);
    const failure = simulatePlan(session, session.plans[0], evidence.condition!);
    expect(failure).toEqual(evidence.failure);
    expect(
      Boolean(evidence.baseline && !evidence.baseline.turnover && evidence.baseline.utility - failure.utility >= 0.12)
      || Boolean(evidence.alternative && evidence.alternative.utility - failure.utility >= 0.12),
    ).toBe(true);
    const alternative = session.plans.find(p => p.id === evidence.alternativePlanId);
    if (alternative) expect(simulatePlan(session, alternative, evidence.condition!)).toEqual(evidence.alternative);
    expect(findPlanCounterexample(session, 'sequence', batch)).toEqual(evidence);
  });

  it('returns honest search exhaustion for frozen programs with the same unchanged result', () => {
    const session = fixture();
    session.plans = [plan('a', step('a', 2, 'hold')), plan('b', step('b', 2, 'hold'))];
    session.opponents = [plan('a-defence', step('a', 13, 'hold')), plan('b-defence', step('b', 13, 'hold'))];
    const batch = analyzeSession(session, { seed: 3, samplesPerOpponent: 2 });
    const evidence = findPlanCounterexample(session, 'a', batch);
    expect(evidence).toMatchObject({ found: false, numRuns: 128, path: null, failure: null, condition: null });
    expect(evidence.message).toMatch(/128/);
  });
});
