import { describe, expect, it } from 'vitest';
import { fixture, nominal, plan, step } from '../src/ai/fixtures';
import { simulatePlan } from '../src/ai/simulation';
import type { CoachConstraint } from '../src/coach/contracts';
import { assertRevisionHonorsConstraints, buildRevisionEvidence, planFingerprint } from './plugin';
import { revisionPrompt } from './prompts';
import { planStructure } from '../src/ai/program';

describe('evidence-bound model revision', () => {
  it('does not count renaming steps as a substantive tactical revision', () => {
    const original = fixture().plans[0];
    const renamed = structuredClone(original);
    renamed.title = 'A different title';
    renamed.steps[0].id = 'renamed-first';
    renamed.steps[1].after = 'renamed-first';
    expect(planFingerprint(renamed)).toBe(planFingerprint(original));
    renamed.steps[0].start = .25;
    expect(planFingerprint(renamed)).not.toBe(planFingerprint(original));
  });
  it('recomputes the failed trace rather than accepting client success or failure claims', () => {
    const session = fixture();
    const defender = session.scene.players.find(p => p.id === 13)!;
    defender.x = 25; defender.y = 20;
    const evidence = buildRevisionEvidence(session, session.plans[0].id, nominal).evidence;
    const actual = simulatePlan(session, session.plans[0], nominal);
    expect(actual.turnover).toBe(true);
    expect(evidence.events).toEqual(actual.events);
    expect(evidence.comparisons[0].outcome).toBe(actual.outcome);
  });
  it('accepts a verified baseline deterioration even without a turnover or better alternative', () => {
    const session = fixture();
    Object.assign(session.scene.players.find(p => p.id === 2)!, { x: 70, y: 34 });
    Object.assign(session.scene.players.find(p => p.id === 13)!, { x: 70, y: 39 });
    session.scene.ball = { x: 70, y: 34 };
    const shoot = step('shot', 2, 'shoot', { target: { x: 105, y: 34 }, start: .6, end: .6, condition: 'opponent_far', radius: 4.4 });
    session.plans = [plan('a', shoot), plan('b', { ...shoot, id: 'other-shot' })];
    const cover = step('cover', 13, 'move', { target: { x: 70, y: 36.5 }, end: 1 });
    session.opponents = [plan('watch', cover), plan('other', { ...cover, id: 'other-cover' })];
    const failure = simulatePlan(session, session.plans[0], nominal);
    const baseline = simulatePlan(session, session.plans[0], { ...nominal, reaction: .8 });
    expect(failure.turnover).toBe(false);
    expect(baseline.utility - failure.utility).toBeGreaterThanOrEqual(.12);
    expect(() => buildRevisionEvidence(session, 'a', nominal)).not.toThrow();
  });

  it('treats plans with the same actors, actions, receivers and dependencies as one tactic, whatever the timing', () => {
    const a = plan('a', step('p', 7, 'pass', { targetId: 9, start: 0, end: 2, target: { x: 91, y: 41 } }), step('s', 9, 'shoot', { after: 'p', target: { x: 105, y: 32 } }));
    const b = plan('b', step('x', 7, 'pass', { targetId: 9, start: .5, end: 4, target: { x: 90, y: 40 } }), step('y', 9, 'shoot', { after: 'x', target: { x: 105, y: 35 } }));
    expect(planStructure(a)).toBe(planStructure(b));
    const differentReceiver = plan('c', step('x', 7, 'pass', { targetId: 10 }), step('y', 9, 'shoot', { after: 'x' }));
    expect(planStructure(differentReceiver)).not.toBe(planStructure(a));
    const carryNear = plan('d', step('c', 7, 'carry', { target: { x: 87, y: 50 } }));  // 3 m grid cell (29, 17)
    expect(planStructure(plan('e', step('c', 7, 'carry', { target: { x: 88, y: 51 } })))).toBe(planStructure(carryNear));
    expect(planStructure(plan('f', step('c', 7, 'carry', { target: { x: 95, y: 52 } })))).not.toBe(planStructure(carryNear));
  });

  describe('typed coach constraints on revisions', () => {
    const rule = (patch: Partial<CoachConstraint>): CoachConstraint => ({ kind: 'avoid-action', playerId: null, action: null, x: null, y: null, text: 'Rule.', ...patch });

    it('rejects a revised plan that uses a forbidden action and accepts one that does not', () => {
      const session = fixture();
      const revised = structuredClone(session.plans[1]);
      revised.id = 'revised';
      const used = revised.steps[0];
      const forbidden = rule({ playerId: used.actorId, action: used.kind, text: 'Forbidden by the coach.' });
      expect(() => assertRevisionHonorsConstraints(session, revised, [forbidden], nominal)).toThrow(/Forbidden by the coach/);
      const unrelated = rule({ playerId: used.actorId, action: used.kind === 'shoot' ? 'press' : 'shoot', text: 'Other.' });
      expect(() => assertRevisionHonorsConstraints(session, revised, [unrelated], nominal)).not.toThrow();
      expect(() => assertRevisionHonorsConstraints(session, revised, [], nominal)).not.toThrow();
    });

    it('rejects a revision whose trace puts a stay-behind-ball player ahead of the ball', () => {
      const session = fixture();
      // Home #3 starts at x=30 while the carrier holds the ball at x=20, so every trace has #3 ahead of it.
      const revised = plan('holds', step('hold-ball', 2, 'hold'));
      const ahead = rule({ kind: 'stay-behind-ball', playerId: 3, text: 'Home #3 stays behind the ball.' });
      expect(() => assertRevisionHonorsConstraints(session, revised, [ahead], nominal)).toThrow(/stays behind the ball/);
      // Home #1 (goalkeeper at x=3) is behind the ball in every frame, so the same revision is accepted.
      const behind = rule({ kind: 'stay-behind-ball', playerId: 1, text: 'Goalkeeper stays behind the ball.' });
      expect(() => assertRevisionHonorsConstraints(session, revised, [behind], nominal)).not.toThrow();
    });

    it('rejects a fixed-start constraint that the scene no longer satisfies', () => {
      const session = fixture();
      const player = session.scene.players.find(p => p.id === 2)!;
      const fixed = rule({ kind: 'fixed-start', playerId: 2, x: player.x + 3, y: player.y, text: 'Home #2 starts at the sketch position.' });
      expect(() => assertRevisionHonorsConstraints(session, structuredClone({ ...session.plans[1], id: 'r' }), [fixed], nominal)).toThrow(/sketch position/);
    });

    it('grounds the model prompt in the typed constraints', () => {
      const session = fixture();
      const constraints = [rule({ playerId: 2, action: 'pass', text: 'Home #2 must not pass.' })];
      const text = revisionPrompt(session, session.plans[0], nominal, {}, undefined, constraints);
      expect(text).toContain('COACH CONSTRAINTS');
      expect(text).toContain('Home #2 must not pass.');
      expect(revisionPrompt(session, session.plans[0], nominal, {})).toContain('COACH CONSTRAINTS:\n[]');
    });
  });
});
