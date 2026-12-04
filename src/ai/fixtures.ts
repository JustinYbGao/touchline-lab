import type { Player } from '../domain';
import type { AiSession, SampleCondition, Step, TacticalPlan } from './contracts';

export function step(id: string, actorId: number, kind: Step['kind'], overrides: Partial<Step> = {}): Step {
  return { id, actorId, kind, target: { x: 20, y: 20 }, targetId: null,
    start: 0, end: 2, after: null, condition: 'always', radius: 2, ...overrides };
}

export function plan(id: string, ...steps: Step[]): TacticalPlan {
  return { id, title: id, summary: `Test fixture ${id}`, steps };
}

export function fixture(): AiSession {
  const players: Player[] = [
    { id: 1, number: 1, team: 'home', role: 'GK', x: 3, y: 34 },
    { id: 2, number: 2, team: 'home', role: 'W', x: 20, y: 20 },
    { id: 3, number: 3, team: 'home', role: 'CM', x: 30, y: 20 },
    { id: 4, number: 4, team: 'home', role: 'ST', x: 39, y: 20 },
    ...Array.from({ length: 7 }, (_, i): Player => (
      { id: i + 5, number: i + 5, team: 'home', role: 'CB', x: 7 + i * 2, y: 39 })),
    { id: 12, number: 1, team: 'away', role: 'GK', x: 103, y: 45 },
    { id: 13, number: 2, team: 'away', role: 'FB', x: 25, y: 22.4 },
    ...Array.from({ length: 9 }, (_, i): Player => (
      { id: i + 14, number: i + 3, team: 'away', role: 'CB', x: 48 + i * 3, y: 46 })),
  ];
  return {
    title: 'Pass test', brief: 'A session for core tests.', facts: ['Home starts with the ball'],
    assumptions: ['Other positions are synthetic'], limitations: ['One possession only'], objective: 'chance',
    scene: { id: 'test', title: 'Test scene', subtitle: 'Test', description: 'Synthetic positions',
      source: 'synthetic', sourceLabel: 'Test positions', players, ball: { x: 20, y: 20 }, focusId: 2,
      minute: '12', score: '0–0', insight: 'Test ball progression' },
    plans: [
      plan('sequence',
        step('first', 2, 'pass', { target: { x: 30, y: 20 }, targetId: 3 }),
        step('second', 3, 'pass', { target: { x: 39, y: 20 }, targetId: 4, after: 'first' })),
      plan('safe', step('shield', 2, 'hold')),
    ],
    opponents: [
      plan('watch', step('stay', 13, 'hold')),
      plan('hunt', step('rush', 13, 'press')),
    ],
  };
}

export const nominal: SampleCondition = { opponentId: 'watch', reaction: 0, pace: 1, passError: 0, seed: 5 };
