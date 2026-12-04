import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS, type Condition, type Plan, type Player, type Scenario } from './domain';
import { SCENARIOS } from './data/scenarios';
import { analyzeScenario, findCounterexample, generatePlans, simulate } from './engine';

const staticDefense: Condition = {
  mode: 'protect',
  reaction: 8,
  cover: 1,
  marking: 1,
  seed: 1,
};

const focus: Player = { id: 7, number: 7, team: 'home', role: 'W', x: 20, y: 30 };
const recipient: Player = { id: 9, number: 9, team: 'home', role: 'ST', x: 38, y: 30 };
const keeper: Player = { id: 101, number: 1, team: 'away', role: 'GK', x: 103, y: 34 };
const lastDefender: Player = { id: 104, number: 4, team: 'away', role: 'CB', x: 80, y: 13 };

function passingFixture(defenders: Player[] = [], receiver = recipient): Scenario {
  return {
    id: 'test-pass',
    title: 'Passing fixture',
    subtitle: '',
    description: '',
    source: 'synthetic',
    sourceLabel: 'Test',
    players: [focus, receiver, keeper, lastDefender, ...defenders],
    ball: { x: focus.x, y: focus.y },
    focusId: focus.id,
    minute: '00:00',
    score: '0–0',
    insight: '',
  };
}

function passTo(receiver: Player): Plan {
  return {
    id: 'test-pass',
    kind: 'recycle',
    label: 'Pass',
    description: '',
    target: receiver,
    receiverId: receiver.id,
    release: 0,
  };
}

const options = { ...DEFAULT_OPTIONS, samplesPerMode: 8 };

describe('Touchline Lab simulation', () => {
  it('generates a finite set of plans tied to actual players for each synthetic setup', () => {
    expect(SCENARIOS).toHaveLength(3);
    for (const scenario of SCENARIOS) {
      expect(scenario.players).toHaveLength(22);
      expect(new Set(scenario.players.map(player => player.id)).size).toBe(22);
      expect(scenario.source).toBe('synthetic');
      const plans = generatePlans(scenario, options);
      expect(plans.length).toBeLessThanOrEqual(16);
      expect(new Set(plans.map(plan => plan.kind))).toEqual(new Set(options.allowedActions));
      expect(new Set(plans.map(plan => plan.id)).size).toBe(plans.length);
      for (const plan of plans) {
        expect(Number.isFinite(plan.target.x) && Number.isFinite(plan.target.y)).toBe(true);
        expect(plan.target.x).toBeGreaterThanOrEqual(0);
        expect(plan.target.x).toBeLessThanOrEqual(105);
        expect(plan.target.y).toBeGreaterThanOrEqual(0);
        expect(plan.target.y).toBeLessThanOrEqual(68);
        if (plan.kind !== 'cutin') {
          expect(scenario.players.find(player => player.id === plan.receiverId)?.team).toBe('home');
        }
      }
    }
  });

  it('records bounded finite frames with bounded speed, acceleration, and duration', () => {
    const scenario = SCENARIOS[0];
    for (const plan of generatePlans(scenario, options)) {
      const result = simulate(scenario, plan, { ...staticDefense, mode: 'press', reaction: 0.3 });
      expect(result.frames[0].time).toBe(0);
      expect(result.frames[0].players).toHaveLength(22);
      expect(result.frames.at(-1)?.time).toBe(result.duration);
      expect(result.duration).toBeLessThanOrEqual(8);
      expect(Number.isFinite(result.quality)).toBe(true);
      expect(result.quality).toBeGreaterThanOrEqual(0);
      expect(result.quality).toBeLessThanOrEqual(1);
      for (const [index, frame] of result.frames.entries()) {
        for (const { x, y } of [frame.ball, ...frame.players]) {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
          expect(x >= 0 && x <= 105 && y >= 0 && y <= 68).toBe(true);
        }
        if (index === 0) continue;
        const previous = result.frames[index - 1];
        expect(frame.time - previous.time).toBeCloseTo(0.1);
        for (const [playerIndex, player] of frame.players.entries()) {
          const prior = previous.players[playerIndex];
          expect(Math.hypot(player.x - prior.x, player.y - prior.y)).toBeLessThanOrEqual(0.751);
          const deltaVelocity = Math.hypot((player.vx ?? 0) - (prior.vx ?? 0), (player.vy ?? 0) - (prior.vy ?? 0));
          expect(deltaVelocity).toBeLessThanOrEqual(0.466);
        }
      }
    }
  });

  it('brakes an initially stationary run approaching the goal line', () => {
    const runner = { ...focus, x: 104, y: 55 };
    const fixture = passingFixture();
    const scenario = { ...fixture, ball: runner, players: [runner, ...fixture.players.slice(1)] };
    const plan: Plan = { ...passTo(recipient), kind: 'cutin', target: { x: 105, y: 55 }, release: 3 };
    const { frames } = simulate(scenario, plan, staticDefense);

    expect(Math.max(...frames.map(frame => frame.players[0].x))).toBeLessThanOrEqual(105);
    for (const [index, frame] of frames.entries()) {
      if (index === 0) continue;
      const prior = frames[index - 1].players[0];
      const runner = frame.players[0];
      expect(Math.abs(runner.vx! - prior.vx!)).toBeLessThanOrEqual(0.466);
      expect(runner.x - prior.x).toBeCloseTo(runner.vx! * 0.1);
    }
  });

  it('brakes an infeasible incoming velocity while allowing the player to run off', () => {
    const fullback: Player = { id: 2, number: 2, team: 'home', role: 'FB', x: 104.9, y: 55, vx: 7 };
    const fixture = passingFixture();
    const scenario = { ...fixture, players: [...fixture.players, fullback] };
    const plan: Plan = { ...passTo(recipient), kind: 'cutin', target: { x: 32, y: 30 }, release: 4 };
    const result = simulate(scenario, plan, staticDefense);
    const positions = result.frames.map(frame => frame.players.at(-1)!);

    expect(positions[1].x).toBeGreaterThan(105);
    expect(Math.max(...positions.map(player => player.x))).toBeLessThan(111.1);
    expect(positions.at(-1)!.x).toBeLessThanOrEqual(105);
    expect(result.events).toContainEqual(expect.objectContaining({ type: 'player_runoff', playerId: fullback.id }));
    for (const [index, player] of positions.entries()) {
      if (index === 0) continue;
      const prior = positions[index - 1];
      expect(Math.abs(player.vx! - prior.vx!)).toBeLessThanOrEqual(0.466);
      expect(player.x - prior.x).toBeCloseTo(player.vx! * 0.1);
    }
  });

  it('ends possession when momentum takes the ball across the goal line', () => {
    const runner = { ...focus, x: 104.9, y: 55, vx: 7 };
    const fixture = passingFixture();
    const scenario = { ...fixture, ball: runner, players: [runner, ...fixture.players.slice(1)] };
    const plan: Plan = { ...passTo(recipient), kind: 'cutin', target: { x: 105, y: 55 }, release: 3 };
    const result = simulate(scenario, plan, staticDefense);

    expect(result.outcome).toBe('out');
    expect(result.turnover).toBe(true);
    expect(result.frames.at(-1)?.ball).toEqual({ x: 105, y: 55 });
    expect(result.frames.at(-1)?.ownerId).toBeNull();
  });

  it('checks the direct receiver for offside at release', () => {
    const beyondLastDefender = { ...recipient, x: 92 };
    const scenario = passingFixture([], beyondLastDefender);
    const result = simulate(scenario, passTo(beyondLastDefender), staticDefense);
    expect(result.turnover).toBe(true);
    expect(result.events.some(event => event.type === 'offside' && event.playerId === recipient.id)).toBe(true);
  });

  it('intercepts the swept pass when a defender is between ball samples', () => {
    const blocker: Player = { id: 108, number: 8, team: 'away', role: 'DM', x: 21, y: 30 };
    const closed = simulate(passingFixture([blocker]), passTo(recipient), staticDefense);
    const open = simulate(passingFixture([{ ...blocker, y: 38 }]), passTo(recipient), staticDefense);
    expect(closed.outcome).toBe('intercepted');
    expect(closed.events.find(event => event.type === 'interception')?.playerId).toBe(blocker.id);
    expect(open.outcome).toBe('received');
    expect(open.retained).toBe(true);
  });

  it('keeps a held fullback at their station while making them available for a pass', () => {
    const fullback = { ...recipient, role: 'FB' };
    const plan = { ...passTo(fullback), target: { x: fullback.x + 5, y: fullback.y }, release: 0.7 };
    const result = simulate(passingFixture([], fullback), plan, staticDefense);
    expect(result.outcome).toBe('received');
    for (const frame of result.frames) {
      const body = frame.players.find(player => player.id === fullback.id)!;
      expect(body.x).toBe(fullback.x);
      expect(body.y).toBe(fullback.y);
    }
  });

  it('returns the same ranked results for the same conditions with accurate progress', () => {
    const scenario = SCENARIOS[0];
    const progress: [number, number][] = [];
    const { elapsedMs: elapsed, ...first } = analyzeScenario(scenario, options, (done, total) => {
      progress.push([done, total]);
    });
    const { elapsedMs: repeatedElapsed, ...second } = analyzeScenario(scenario, options);
    expect(elapsed).toBeGreaterThanOrEqual(0);
    expect(repeatedElapsed).toBeGreaterThanOrEqual(0);
    expect(first).toEqual(second);
    expect(first.totalRuns).toBe(first.all.length * 3 * options.samplesPerMode);
    expect(progress.at(-1)).toEqual([first.totalRuns, first.totalRuns]);
    expect(new Set(first.recommendations.map(item => item.plan.kind)).size).toBe(first.recommendations.length);
    expect(first.recommendations.length).toBeLessThanOrEqual(3);
    expect(first.all.some(item => item.shots > 0)).toBe(true);
    expect(first.all.some(item => item.completed > 0 && item.turnovers > 0)).toBe(true);
    for (const item of first.all) {
      expect(item.byMode.every(mode => mode.samples === options.samplesPerMode)).toBe(true);
      expect([item.quality, item.robustness, item.score].every(value => value >= 0 && value <= 1)).toBe(true);
    }
  });

  it('finds and shrinks a reproducible adverse variation of a credible default plan', () => {
    const original = SCENARIOS[0];
    const analysis = analyzeScenario(original, DEFAULT_OPTIONS);
    const recommended = analysis.recommendations[0];
    const counterexample = findCounterexample(original, recommended, DEFAULT_OPTIONS);
    expect(counterexample.found).toBe(true);
    expect(counterexample.changes.length).toBeGreaterThan(0);
    expect(counterexample.path).toBeTruthy();
    expect(counterexample.selected?.condition).toEqual(counterexample.alternative?.condition);
    expect(counterexample.alternativePlan?.kind).not.toBe(recommended.plan.kind);
    expect(counterexample.variant).toBeDefined();
    expect(counterexample.selected).toEqual(simulate(
      counterexample.variant!, recommended.plan, counterexample.selected!.condition,
    ));
    expect(counterexample.alternative).toEqual(simulate(
      counterexample.variant!, counterexample.alternativePlan!, counterexample.alternative!.condition,
    ));
    expect(findCounterexample(original, recommended, DEFAULT_OPTIONS)).toEqual(counterexample);
  });

  it('replays sampled and counterexample traces with the original fullback instruction', () => {
    const scenario = SCENARIOS[0];
    const attackWithFullbacks = { ...options, holdFullback: false };
    const recommendation = analyzeScenario(scenario, attackWithFullbacks).recommendations[0];
    expect(simulate(scenario, recommendation.plan, recommendation.example.condition, true, attackWithFullbacks))
      .toEqual(recommendation.example);
    expect(simulate(scenario, recommendation.plan, recommendation.worst.condition, true, attackWithFullbacks))
      .toEqual(recommendation.worst);
    expect(simulate(scenario, recommendation.plan, recommendation.example.condition)).not.toEqual(recommendation.example);

    const counterexample = findCounterexample(scenario, recommendation, attackWithFullbacks);
    expect(counterexample.found).toBe(true);
    expect(simulate(counterexample.variant!, recommendation.plan, counterexample.selected!.condition, true, attackWithFullbacks))
      .toEqual(counterexample.selected);
    expect(simulate(counterexample.variant!, counterexample.alternativePlan!, counterexample.alternative!.condition, true, attackWithFullbacks))
      .toEqual(counterexample.alternative);
  });

  it('reports when action constraints leave no alternative to check', () => {
    const constrained = { ...options, allowedActions: ['cross'] as const };
    const singleAction = { ...constrained, allowedActions: [...constrained.allowedActions] };
    const recommendation = analyzeScenario(SCENARIOS[0], singleAction).recommendations[0];
    const result = findCounterexample(SCENARIOS[0], recommendation, singleAction);
    expect(result.found).toBe(false);
    expect(result.numRuns).toBe(0);
    expect(result.variant).toBeUndefined();
  });
});
