import { describe, expect, it } from 'vitest';
import recorded from '../../public/data/player-development-example.json';
import aiExample from '../../public/data/ai-example.json';
import reviewed from '../../docs/kiro-handoff/review-evidence/2026-11-28-diagnostic-false-rejection.json';
import keeperCase from '../../docs/kiro-handoff/review-evidence/2026-11-28-goalkeeper-bound.json';
import { simulatePlan } from './simulation';
import { analyzeSession } from './experiment';
import fc from 'fast-check';
import { ACCELERATION, ARRIVED, CARRY_SPEED, FIELD_SPEED, KEEPER_SPEED, assertExecutable, topSpeed, contractFindings, executionFindings, fastestArrivalTicks, observedFindings, parkedDefendersRun, waitingFindings } from './diagnostics';
import { fixture, plan, step } from './fixtures';
import { parseSession } from './validation';

const only = (steps: ReturnType<typeof step>[]) => { const session = fixture(); session.plans = [plan('under-test', ...steps), session.plans[1]]; return { session, plan: session.plans[0] }; };

describe('generation-time contract findings (proven timing defects)', () => {
  it('PROVES a defect when a run window is shorter than the run is physically able to take and later steps depend on it', () => {
    const { session, plan: p } = only([
      step('run', 2, 'carry', { target: { x: 80, y: 20 }, start: 0, end: 1 }),
      step('then-pass', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'run', start: 0, end: 9 }),
    ]);
    const found = contractFindings(session, p);
    expect(found).toHaveLength(1);                              // the dependent pass is a consequence, not a second defect
    expect(found[0]).toMatchObject({ kind: 'impossible', code: 'window-too-short', planId: 'under-test', stepId: 'run' });
    expect(found[0].message).toContain('home #2 carry');
    expect(found[0].message).toContain('window 0-1 s');
    expect(found[0].message).toContain('60.0 m');
    expect(found[0].message).toContain('This holds whatever the opponents do');
    expect(found[0].message).toContain('"then-pass"');
    expect(found[0].message).not.toMatch(/no defenders/i);       // the proof does not involve any defenders
    expect(() => assertExecutable(session, [p])).toThrow(/cannot execute as written.*Do not change player positions/);
  });

  it('reports a pass the changed test scene could not complete as a risk that names the scene, never as a rejection', () => {
    const { session, plan: p } = only([step('lost-ball', 2, 'pass', { target: { x: 80, y: 50 }, targetId: 4, start: 0, end: 4 })]);
    expect(contractFindings(session, p)).toEqual([]);            // nothing is proven
    expect(() => assertExecutable(session, [p])).not.toThrow();
    const observed = observedFindings(session, p);
    expect(observed).toMatchObject([{ kind: 'risk', code: 'blocked-in-test-scene', stepId: 'lost-ball' }]);
    expect(observed[0].message).toContain('every opponent is moved to the far goal line');
    expect(observed[0].message).toContain('may not happen in your situation');
    expect(observed[0].message).not.toMatch(/no defenders|nobody defends|even with no/i);
  });

  it('keeps a deliberate possession hold valid and reports its measured wait as a risk, never as a rejection', () => {
    const { session, plan: p } = only([
      step('shield', 2, 'carry', { target: { x: 22, y: 20 }, start: 0, end: 3 }),
      step('wait', 2, 'hold', { after: 'shield', start: 0, end: 4 }),
      step('release', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'wait', start: 0, end: 8 }),
    ]);
    expect(contractFindings(session, p)).toEqual([]);
    expect(() => assertExecutable(session, [p])).not.toThrow();
    const waits = waitingFindings(session, p);
    expect(waits).toMatchObject([{ kind: 'risk', code: 'carrier-wait', stepId: 'wait' }]);
    expect(waits[0].message).toMatch(/holds the ball for \d\.\d s/);
  });

  it('keeps a guard-skipped branch valid: the branch for a blocked lane does not run when the lane is open', () => {
    const { session, plan: p } = only([
      step('open', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, condition: 'lane_open', radius: 2, start: 0, end: 4 }),
      step('blocked', 2, 'pass', { target: { x: 39, y: 20 }, targetId: 4, condition: 'lane_blocked', radius: 2, start: 0, end: 4 }),
      step('after-blocked', 4, 'hold', { after: 'blocked', start: 0, end: 6 }),
    ]);
    expect(contractFindings(session, p)).toEqual([]);
    expect(() => assertExecutable(session, [p])).not.toThrow();
  });

  it('reports a provably unreachable run with nothing depending on it, or behind a cue, as a risk (still proven, not grounds for rejection)', () => {
    const { session, plan: p } = only([
      step('hold-ball', 2, 'hold', { start: 0, end: 4 }),
      step('far-run', 3, 'move', { target: { x: 100, y: 60 }, start: 0, end: 1 }),
      step('guarded-run', 4, 'move', { target: { x: 100, y: 5 }, start: 0, end: 1, condition: 'opponent_near', radius: 8 }),
      step('after-guarded', 4, 'hold', { after: 'guarded-run', start: 0, end: 6 }),
    ]);
    const found = contractFindings(session, p);
    expect(found).toMatchObject([{ kind: 'risk', code: 'window-too-short', stepId: 'far-run' }, { kind: 'risk', code: 'window-too-short', stepId: 'guarded-run' }]);
    expect(found[0].message).toContain('Nothing depends on it');
    expect(found[1].message).toContain('only runs if its cue fires');
    expect(() => assertExecutable(session, [p])).not.toThrow();
  });

  it('flags a ball action that waits after its dependency, without rejecting it', () => {
    const { session, plan: p } = only([
      step('first', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3, start: 0, end: 3 }),
      step('late', 3, 'pass', { target: { x: 39, y: 20 }, targetId: 4, after: 'first', start: 3, end: 8 }),
    ]);
    expect(waitingFindings(session, p)).toMatchObject([{ kind: 'risk', code: 'scheduled-wait', stepId: 'late' }]);
    expect(contractFindings(session, p)).toEqual([]);
  });

  it('does not change the stored session, the opponents or the engine results', () => {
    const { session, plan: p } = only([step('run', 2, 'carry', { target: { x: 80, y: 20 }, start: 0, end: 1 })]);
    const before = JSON.stringify(session);
    const batch = JSON.stringify(analyzeSession(session).results.map(result => [result.shots, result.turnovers, result.retained, result.score]));
    executionFindings(session, p); parkedDefendersRun(session, p);
    expect(JSON.stringify(session)).toBe(before);
    expect(JSON.stringify(analyzeSession(session).results.map(result => [result.shots, result.turnovers, result.retained, result.score]))).toBe(batch);
  });
});

describe('historical programs are untouched by the generation-time boundary', () => {
  // public/data/ai-example.json (a recorded model scenario) contains a proven timing defect: "b1_2_move" asks home #2 to cover 19.5 m in 2.8 s.
  const earlier = structuredClone(aiExample.session) as unknown as ReturnType<typeof fixture>;
  // The recorded development example's first version is an early-prototype generation; the proof cannot establish its old problems, so they are only observations.
  const recordedFirst = structuredClone(recorded.case.revisions[0].session) as unknown as ReturnType<typeof fixture>;

  it('still parses a stored session that contains a proven timing defect, and the stored plans are unchanged', () => {
    const before = JSON.stringify(earlier);
    const proven = earlier.plans.flatMap(p => contractFindings(earlier, p)).filter(finding => finding.kind === 'impossible');
    expect(proven.map(finding => finding.stepId)).toEqual(['b1_2_move']);   // the recorded scenario really contains a proven defect
    expect(() => parseSession(earlier, 1)).not.toThrow();                    // the storage/import parser is deliberately not tightened
    expect(JSON.stringify(earlier)).toBe(before);
    expect(() => assertExecutable(earlier, earlier.plans)).toThrow(/cannot execute as written/);   // only a fresh authoring path would run this
  });

  it('shows the older observed problems of the recorded development example as risks, never as a rejection', () => {
    const findings = recordedFirst.plans.flatMap(p => executionFindings(recordedFirst, p));
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every(finding => finding.kind === 'risk')).toBe(true);
    expect(() => assertExecutable(recordedFirst, recordedFirst.plans)).not.toThrow();
  });

  it('replays the stored plans with the same numbers as before the diagnostics existed', () => {
    const batch = analyzeSession(recordedFirst);
    expect(batch.runs).toBe(216);
    expect(batch.results.map(result => [result.plan.id, result.shots, result.turnovers, result.retained])).toEqual([
      ['low-cross-near-post', 0, 72, 0], ['pass-back-overlap', 0, 72, 0], ['inside-cut-if-open', 0, 72, 0]]);
  });
});

// Exact inputs recorded by the 2026-11-28 review (docs/kiro-handoff/review-evidence). They are used unmodified: no guard, schedule or position is edited.
describe.each(reviewed.cases)('recorded review case "$name"', recordedCase => {
  const session = parseSession(recordedCase.session, 1);
  const plan = session.plans.find(candidate => candidate.id === recordedCase.planId)!;

  it('the original executor completes every step and keeps possession (the recorded evidence still reproduces)', () => {
    const original = simulatePlan(session, plan, recordedCase.condition);
    expect(original.turnover).toBe(false);
    expect(original.outcome).toBe(recordedCase.original.outcome);
    expect(original.execution.map(({ stepId, status, blocker }) => ({ stepId, status, blocker })))
      .toEqual(recordedCase.original.execution.map(({ stepId, status, blocker }) => ({ stepId, status, blocker })));
    expect(original.execution.every(item => item.status === 'completed')).toBe(true);
  });

  it('the generation gate admits it: no contract defect is proven, so assertExecutable does not throw', () => {
    expect(contractFindings(session, plan).filter(finding => finding.kind === 'impossible')).toEqual([]);
    expect(() => assertExecutable(session, [plan])).not.toThrow();
  });
});

describe('the movement-window proof is sound against the real engine', () => {
  // The proof says a player cannot arrive sooner than `fastestArrivalTicks`. Whatever the engine does must never beat it, for any start, target and initial velocity.
  const arbitrary = fc.record({
    x: fc.double({ min: 2, max: 103, noNaN: true }), y: fc.double({ min: 2, max: 66, noNaN: true }),
    tx: fc.double({ min: 0, max: 105, noNaN: true }), ty: fc.double({ min: 0, max: 68, noNaN: true }),
    vx: fc.double({ min: -9, max: 9, noNaN: true }), vy: fc.double({ min: -9, max: 9, noNaN: true }),
  });

  it.each([['an off-ball move', 'move', 4], ['a carry by the player who starts with the ball', 'carry', 2]] as const)('never arrives sooner than the bound for %s', (_label, kind, actorId) => {
    fc.assert(fc.property(arbitrary, ({ x, y, tx, ty, vx, vy }) => {
      const session = fixture();
      const actor = session.scene.players.find(player => player.id === actorId)!;
      Object.assign(actor, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, vx, vy });
      if (kind === 'carry') session.scene.ball = { x: actor.x, y: actor.y };
      const target = { x: Math.round(tx * 10) / 10, y: Math.round(ty * 10) / 10 };
      const p = plan('probe', step('go', actorId, kind, { target, start: 0, end: 10 }));
      const arrival = parkedDefendersRun(session, p).execution[0];
      if (arrival.status !== 'completed') return true;           // never arrived in the run: the bound is trivially respected
      return Math.round(arrival.endedAt! * 10) >= fastestArrivalTicks(actor, target);
    }), { numRuns: 300, seed: 20261128 });
  });

  it('is pinned to the engine: the constants it assumes are the ones the engine uses, and the bound is not trivially weak', () => {
    const session = fixture();
    const actor = session.scene.players.find(player => player.id === 4)!;     // off-ball home player at rest at (39, 20)
    const target = { x: 39, y: 50 };                                          // 30 m straight
    const p = plan('straight', step('go', 4, 'move', { target, start: 0, end: 10 }));
    const actual = Math.round(parkedDefendersRun(session, p).execution[0].endedAt! * 10);
    const bound = fastestArrivalTicks(actor, target);
    expect(ACCELERATION).toBe(4.65); expect(ARRIVED).toBe(0.19);
    expect(bound).toBeLessThanOrEqual(actual);
    expect(bound).toBeGreaterThan(actual * 0.7);                              // braking costs the engine a little; a bound far below it would prove nothing
  });
});

// The 2026-11-28 goalkeeper case, unmodified. The engine lets a goalkeeper carry at 6 m/s (5 m/s only without the ball), so a 20 m carry in 4.2 s is possible.
describe('recorded review case "keeper-release" (goalkeeper carrying at the carrying speed)', () => {
  const session = parseSession(keeperCase.session, 1);
  const p = session.plans.find(candidate => candidate.id === keeperCase.planId)!;

  it('the original executor completes the 20 m carry at 4.2 s and the dependent pass, keeping possession', () => {
    const original = simulatePlan(session, p, keeperCase.condition);
    expect(original.turnover).toBe(false);
    expect(original.execution.map(({ stepId, status, blocker, endedAt }) => ({ stepId, status, blocker, endedAt })))
      .toEqual(keeperCase.original.execution.map(({ stepId, status, blocker, endedAt }) => ({ stepId, status, blocker, endedAt })));
    expect(original.execution.every(item => item.status === 'completed')).toBe(true);
  });

  it('is admitted: the bound uses the goalkeeper\'s highest legal speed, so no timing defect is proven and the prose names that speed', () => {
    expect(contractFindings(session, p)).toEqual([]);
    expect(() => assertExecutable(session, [p])).not.toThrow();
    expect(fastestArrivalTicks(session.scene.players.find(player => player.id === 1)!, { x: 40, y: 10 })).toBeLessThanOrEqual(42);   // 4.2 s
    // A window shorter than the carrying-speed bound is still a proven defect, and the message states the speed the bound really used (6, not 5).
    const tooShort = plan('too-short', step('carry', 1, 'carry', { target: { x: 40, y: 10 }, start: 0, end: 3.2 }), step('release', 1, 'pass', { target: { x: 30, y: 20 }, targetId: 3, after: 'carry', start: 0, end: 10 }));
    const proven = contractFindings(session, tooShort);
    expect(proven).toMatchObject([{ kind: 'impossible', code: 'window-too-short', stepId: 'carry' }]);
    expect(proven[0].message).toContain(`${CARRY_SPEED} m/s`);
    expect(proven[0].message).not.toContain('(5 m/s');
  });
});

describe('the movement-window proof is sound for goalkeepers in every possession state', () => {
  const arbitrary = fc.record({
    x: fc.double({ min: 2, max: 103, noNaN: true }), y: fc.double({ min: 2, max: 66, noNaN: true }),
    tx: fc.double({ min: 0, max: 105, noNaN: true }), ty: fc.double({ min: 0, max: 68, noNaN: true }),
    vx: fc.double({ min: -9, max: 9, noNaN: true }), vy: fc.double({ min: -9, max: 9, noNaN: true }),
  });
  const round = (value: number) => Math.round(value * 10) / 10;

  it.each([['carrying (starts with the ball)', 'carry'], ['off the ball', 'move']] as const)('the real engine never gets a home goalkeeper there sooner than the bound: %s', (_label, kind) => {
    fc.assert(fc.property(arbitrary, ({ x, y, tx, ty, vx, vy }) => {
      const session = fixture();
      const keeper = session.scene.players.find(player => player.id === 1)!;
      Object.assign(keeper, { x: round(x), y: round(y), vx, vy });
      if (kind === 'carry') { session.scene.focusId = 1; session.scene.ball = { x: keeper.x, y: keeper.y }; }
      const target = { x: round(tx), y: round(ty) };
      const arrival = parkedDefendersRun(session, plan('keeper-probe', step('go', 1, kind, { target, start: 0, end: 10 }))).execution[0];
      if (arrival.status !== 'completed') return true;
      return Math.round(arrival.endedAt! * 10) >= fastestArrivalTicks(keeper, target);
    }), { numRuns: 300, seed: 20261129 });
  });

  it('covers the transition: a goalkeeper who runs off the ball, receives, then carries is never faster than the bound over the whole route', () => {
    fc.assert(fc.property(fc.double({ min: 6, max: 30, noNaN: true }), fc.double({ min: 31, max: 60, noNaN: true }), (firstLeg, secondLeg) => {
      const session = fixture();
      const keeper = session.scene.players.find(player => player.id === 1)!;
      Object.assign(keeper, { x: 5, y: 34, vx: 0, vy: 0 });
      const target = { x: round(5 + secondLeg), y: 34 };
      const carry = parkedDefendersRun(session, plan('transition',
        step('feed', 2, 'pass', { target: { x: round(5 + firstLeg), y: 34 }, targetId: 1, start: 0, end: 6 }),
        step('meet', 1, 'move', { target: { x: round(5 + firstLeg), y: 34 }, start: 0, end: 6 }),
        step('go', 1, 'carry', { target, after: 'feed', start: 0, end: 10 }))).execution.find(item => item.stepId === 'go')!;
      if (carry.status !== 'completed') return true;
      return Math.round(carry.endedAt! * 10) >= fastestArrivalTicks(keeper, target);       // the bound is measured from time zero over the whole route
    }), { numRuns: 100, seed: 20261129 });
  });
});

describe('the speeds the bound assumes are the speeds the engine uses', () => {
  // Measured, not copied: two straight runs from rest, 15 m apart (short enough for the slowest case to finish inside the 10 s episode). Acceleration and braking cost the same time in both, so the extra distance
  // divided by the extra time is the engine's cruising speed, which is the cap that applies in that state.
  const arrival = (actorId: number, kind: 'move' | 'carry', distance: number) => {
    const session = fixture();
    const actor = session.scene.players.find(player => player.id === actorId)!;
    Object.assign(actor, { x: 2, y: 34, vx: 0, vy: 0 });
    if (kind === 'carry') { session.scene.focusId = actorId; session.scene.ball = { x: 2, y: 34 }; }
    const exec = parkedDefendersRun(session, plan('probe', step('go', actorId, kind, { target: { x: 2 + distance, y: 34 }, start: 0, end: 10 }))).execution[0];
    expect(exec.status).toBe('completed');
    return exec.endedAt!;
  };
  const steadySpeed = (actorId: number, kind: 'move' | 'carry') => 15 / (arrival(actorId, kind, 40) - arrival(actorId, kind, 25));

  it('goalkeeper: 6 m/s carrying, 5 m/s without the ball; outfield: 6 m/s carrying, 7.2 m/s without it', () => {
    expect(steadySpeed(1, 'carry')).toBeCloseTo(6, 0);
    expect(steadySpeed(1, 'move')).toBeCloseTo(5, 0);
    expect(steadySpeed(2, 'carry')).toBeCloseTo(6, 0);
    expect(steadySpeed(4, 'move')).toBeCloseTo(7.2, 0);
    expect([CARRY_SPEED, KEEPER_SPEED, FIELD_SPEED]).toEqual([6, 5, 7.2]);
  });

  it('topSpeed is the maximum over the states the player can occupy', () => {
    expect(topSpeed('GK')).toBe(6);
    for (const role of ['CB', 'FB', 'CM', 'W', 'ST']) expect(topSpeed(role)).toBe(7.2);
  });
});
