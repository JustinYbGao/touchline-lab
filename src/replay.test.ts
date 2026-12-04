import { expect, it } from 'vitest';
import { frameAt, recommendationForAction } from './replay';
import { analyzeScenario } from './engine';
import { SCENARIOS } from './data/scenarios';
import { DEFAULT_OPTIONS } from './domain';
import type { Frame } from './domain';

const frame = (time: number): Frame => ({ time, players: [], ball: { x: time, y: 0 }, ownerId: null });
it('uses actual timestamps even when capture has sparse or event-specific frames', () => {
  const frames = [frame(0), frame(.2), frame(.35), frame(.8)];
  expect(frameAt({ frames }, .3)?.time).toBe(.2);
  expect(frameAt({ frames }, .8)?.time).toBe(.8);
});
it('plays the final event despite floating point tick accumulation', () => {
  const frames = [frame(0), frame(.1), frame(.20000000000000004)];
  expect(frameAt({ frames }, .2)?.time).toBe(.20000000000000004);
});
it('replays an evaluated training choice even when it is outside the top three', () => {
  const result = analyzeScenario(SCENARIOS[0], { ...DEFAULT_OPTIONS, samplesPerMode: 2 });
  const fourth = result.all.find(item => !result.recommendations.some(rec => rec.plan.kind === item.plan.kind));
  expect(fourth).toBeDefined();
  expect(recommendationForAction(result, fourth!.plan.kind)?.plan.kind).toBe(fourth!.plan.kind);
});
it('does not substitute a different action when the choice has not been evaluated', () => {
  const result = analyzeScenario(SCENARIOS[0], { ...DEFAULT_OPTIONS, allowedActions: ['cross'], samplesPerMode: 2 });
  expect(recommendationForAction(result, 'recycle')).toBeUndefined();
});
