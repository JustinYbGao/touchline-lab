import { describe, expect, it } from 'vitest';
import { fixture, nominal, plan, step } from './fixtures';
import { simulatePlan } from './simulation';
import { analyzeSession } from './experiment';
import { validatePlan } from './validation';

describe('actual action execution diagnostics', () => {
  it('records real pass completion times independently of frame capture', () => {
    const s = fixture();
    const full = simulatePlan(s, s.plans[0], nominal);
    expect(full.execution.map(e => e.status)).toEqual(['completed', 'completed']);
    expect(full.execution[1].startedAt).toBeGreaterThan(full.execution[0].startedAt!);
    expect(full.execution[0].endedAt).toBeGreaterThan(0);
    expect(simulatePlan(s, s.plans[0], nominal, false).execution).toEqual(full.execution);
  });
  it('treats start as the earliest eligibility: a dependent step scheduled later than its dependency waits, while one at 0 follows at once', () => {
    const run = (start: number) => {
      const session = fixture();
      session.plans = [plan('chain',
        step('first', 2, 'pass', { targetId: 3, target: { x: 30, y: 20 }, start: 0, end: 4 }),
        step('second', 3, 'pass', { targetId: 4, target: { x: 39, y: 20 }, after: 'first', start, end: 8 }))];
      session.opponents = [plan('watch', step('stay', 13, 'hold'))];
      return simulatePlan(session, session.plans[0], nominal, true);
    };
    const prompt = run(0); const late = run(3);
    const received = prompt.execution[0].endedAt!;
    expect(prompt.execution[1].startedAt! - received).toBeLessThan(0.2); // within one decision tick
    expect(late.execution[1].startedAt).toBeGreaterThanOrEqual(3);
    expect(late.execution[1].startedAt! - late.execution[0].endedAt!).toBeGreaterThan(1.5);
  });

  it('explains a never-started action waiting for possession', () => {
    const s = fixture();
    const p = plan('no-ball', step('pass', 3, 'pass', { targetId: 4, target: { x: 39, y: 20 } }));
    const result = simulatePlan(s, p, nominal);
    expect(result.execution[0]).toMatchObject({ status: 'not-started', startedAt: null, blocker: 'no-ball' });
  });
  it('distinguishes an unreachable move from its blocked dependent pass', () => {
    const s = fixture();
    const p = plan('late', step('carry', 2, 'carry', { target: { x: 90, y: 20 }, end: 0.5 }),
      step('pass', 2, 'pass', { after: 'carry', targetId: 3, target: { x: 30, y: 20 }, end: 1 }));
    const result = simulatePlan(s, p, nominal);
    expect(result.execution[0]).toMatchObject({ status: 'unfinished', blocker: 'target-not-reached' });
    expect(result.execution[1]).toMatchObject({ status: 'not-started', blocker: 'dependency' });
    s.plans = [p]; s.opponents = [s.opponents[0]];
    const batch = analyzeSession(s, { seed: 4, samplesPerOpponent: 2 });
    expect(batch.results[0]).toMatchObject({ stalled: 2, actionStarts: 2, actionOpportunities: 4, actionCompletions: 0, actionBlocks: 4 });
  });
  it.each([false, true])('skips the unused guarded branch and its dependent steps (reversed: %s)', reversed => {
    const s = fixture();
    const branches = [
      step('near', 2, 'pass', { targetId: 3, target: { x: 30, y: 20 }, condition: 'opponent_near' }),
      step('far', 2, 'pass', { targetId: 4, target: { x: 39, y: 20 }, condition: 'opponent_far' }),
    ];
    if (reversed) branches.reverse();
    const p = validatePlan(plan('conditional', ...branches,
      step('near-follow-up', 3, 'pass', { after: 'near', targetId: 4, target: { x: 39, y: 20 } })), s.scene, 'home');
    s.plans = [p];
    s.opponents = [s.opponents[0], plan('other-watch', step('wait', 13, 'hold'))];
    const result = analyzeSession(s, { seed: 5, samplesPerOpponent: 4 }).results[0];
    expect(result).toMatchObject({ retained: 8, stalled: 0, actionStarts: 8, actionOpportunities: 8, actionCompletions: 8, actionBlocks: 0 });
    expect(result.example.execution.find(e => e.stepId === 'near')).toMatchObject({ status: 'skipped', blocker: 'guard' });
    expect(result.example.execution.find(e => e.stepId === 'near-follow-up')).toMatchObject({ status: 'skipped', blocker: 'branch-skipped' });
  });
  it('recognizes a completed hold by the carrier as the executed branch', () => {
    const s = fixture();
    const p = validatePlan(plan('read-pressure',
      step('release', 2, 'pass', { targetId: 3, target: { x: 30, y: 20 }, condition: 'opponent_near' }),
      step('keep', 2, 'hold', { condition: 'opponent_far' }),
      step('follow-up', 3, 'pass', { after: 'release', targetId: 4, target: { x: 39, y: 20 } })), s.scene, 'home');
    s.plans = [p];
    s.opponents = [s.opponents[0], plan('other-watch', step('wait', 13, 'hold'))];
    const result = analyzeSession(s, { seed: 5, samplesPerOpponent: 4 }).results[0];
    expect(result).toMatchObject({ retained: 8, stalled: 0, actionStarts: 0, actionOpportunities: 0, actionCompletions: 0, actionBlocks: 0 });
    expect(result.example.execution).toMatchObject([
      { status: 'skipped', blocker: 'guard' },
      { status: 'completed', possessionHold: true },
      { status: 'skipped', blocker: 'branch-skipped' },
    ]);
    expect(simulatePlan(s, p, result.exampleCondition, false).execution).toEqual(result.example.execution);
  });
  it('reports a blocked possession action even when the carrier completes a hold', () => {
    const s = fixture();
    s.opponents = [s.opponents[0]];
    s.plans = [plan('missing-follow-up', step('wait', 2, 'hold', { end: 1, condition: 'opponent_far' }),
      step('pass', 3, 'pass', { after: 'wait', targetId: 4, target: { x: 39, y: 20 } }))];
    const result = analyzeSession(s, { seed: 5, samplesPerOpponent: 2 }).results[0];
    expect(result).toMatchObject({ retained: 2, stalled: 2, actionOpportunities: 2, actionCompletions: 0, actionBlocks: 2 });
    expect(result.example.execution).toMatchObject([
      { status: 'completed', possessionHold: true }, { status: 'not-started', blocker: 'no-ball' },
    ]);
  });
  it('uses the guard at the decision after a busy carrier finishes an earlier action', () => {
    const s = fixture();
    Object.assign(s.scene.players.find(p => p.id === 13)!, { x: 20, y: 21.7 });
    s.plans = [plan('carry-then-read', step('carry', 2, 'carry', { target: { x: 25, y: 20 }, end: 3 }),
      step('near', 2, 'pass', { start: 0.1, end: 4, targetId: 3, target: { x: 30, y: 20 }, condition: 'opponent_near' }),
      step('far', 2, 'pass', { start: 0.1, end: 4, targetId: 4, target: { x: 39, y: 20 }, condition: 'opponent_far' }))];
    s.opponents = [s.opponents[0]];
    const result = analyzeSession(s, { seed: 5, samplesPerOpponent: 4 }).results[0];
    expect(result).toMatchObject({ retained: 4, stalled: 0, actionOpportunities: 8, actionCompletions: 8, actionBlocks: 0 });
    expect(result.example.execution[1]).toMatchObject({ status: 'skipped', blocker: 'guard' });
  });
  it.each([false, true])('reports a skipped pass as a stall with no carrier decision (teammate holds: %s)', withHold => {
    const s = fixture();
    const p = plan('guard', step('pass', 2, 'pass', { targetId: 3, target: { x: 30, y: 20 }, condition: 'lane_open', radius: 4 }));
    if (withHold) p.steps.push(step('stay-available', 3, 'hold', { condition: 'opponent_far' }));
    s.plans = [p]; s.opponents = [s.opponents[0]];
    const result = analyzeSession(s, { seed: 5, samplesPerOpponent: 2 }).results[0];
    expect(result).toMatchObject({
      retained: 2, stalled: 2, actionStarts: 0, actionOpportunities: 0, actionCompletions: 0, actionBlocks: 0,
    });
    expect(result.example.execution[0]).toMatchObject({ status: 'skipped', blocker: 'guard' });
    if (withHold) {
      expect(result.example.execution[1]).toMatchObject({ status: 'completed' });
      expect(result.example.execution[1].possessionHold).toBeUndefined();
    }
  });
  it('records possession gained at the receiving off-ball runner’s actual contact time', () => {
    const s = fixture();
    const p = plan('moving-receiver', step('pass', 2, 'pass', { targetId: 3, target: { x: 30, y: 20 }, end: 4 }),
      step('move', 3, 'move', { target: { x: 40, y: 20 }, end: 4 }));
    const captured = simulatePlan(s, p, nominal);
    const receive = captured.events.find(event => event.type === 'receive')!;
    expect(receive).toMatchObject({ playerId: 3, time: 0.431 });
    expect(captured.execution[1]).toMatchObject({ status: 'unfinished', blocker: 'possession-gained', endedAt: receive.time });
    expect(simulatePlan(s, p, nominal, false).execution).toEqual(captured.execution);
  });
  it('records an offside at release as the pass blocker', () => {
    const s = fixture();
    s.scene.players.find(p => p.id === 3)!.x = 100;
    const p = plan('offside', step('pass', 2, 'pass', { targetId: 3, target: { x: 100, y: 20 }, start: 0.2 }));
    const captured = simulatePlan(s, p, nominal);
    expect(captured.events.find(event => event.type === 'offside')).toMatchObject({ playerId: 3, time: 0.2 });
    expect(captured.execution[0]).toMatchObject({ status: 'unfinished', blocker: 'offside', startedAt: 0.2, endedAt: 0.2 });
    expect(simulatePlan(s, p, nominal, false).execution).toEqual(captured.execution);
  });
  it('counts a stopped shot as an executed shot, not a stalled program', () => {
    const s = fixture();
    const p = plan('shoot', step('shot', 2, 'shoot', { target: { x: 105, y: 34 }, end: 5 }));
    const result = simulatePlan(s, p, nominal);
    expect(result.outcome).toBe('shot');
    expect(result.execution[0]).toMatchObject({ status: 'completed', startedAt: 0, blocker: 'none' });
  });
  it('excludes ball actions whose window starts after the episode ends', () => {
    const s = fixture();
    s.plans = [plan('early-shot', step('shot', 2, 'shoot', { target: { x: 105, y: 34 } }),
      step('later', 3, 'carry', { start: 8, end: 9 }))];
    const result = analyzeSession(s, { seed: 5, samplesPerOpponent: 2 }).results[0];
    expect(result).toMatchObject({ actionStarts: 4, actionOpportunities: 4, actionCompletions: 4, actionBlocks: 0 });
    expect(result.example.execution[1]).toMatchObject({ status: 'not-started', blocker: 'time-window' });
  });
  it('does not label an unfinished ball flight as retained possession', () => {
    const s = fixture();
    s.scene.players.find(p => p.id === 3)!.x = 70;
    s.plans = [plan('late-pass', step('late', 2, 'pass', { targetId: 3, target: { x: 70, y: 20 }, start: 9.9, end: 10 }))];
    s.opponents = [s.opponents[0]];
    const r = analyzeSession(s, { seed: 4, samplesPerOpponent: 1 }).results[0];
    expect(r.example.outcome).toBe('incomplete');
    expect(r).toMatchObject({ retained: 0, stalled: 0, actionStarts: 1 });
  });
});
