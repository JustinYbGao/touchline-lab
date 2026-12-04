import type { Player, Scenario, Team } from '../domain';

const ROLES = ['GK', 'FB', 'FB', 'CB', 'CB', 'DM', 'W', 'CM', 'ST', 'AM', 'W'];

function lineup(team: Team, positions: [number, number][]): Player[] {
  return positions.map(([x, y], index) => {
    const number = index + 1;
    return { id: team === 'home' ? number : 100 + number, number, team, role: ROLES[index], x, y };
  });
}

function scenario(
  metadata: Omit<Scenario, 'players' | 'ball' | 'focusId' | 'source' | 'sourceLabel'>,
  home: [number, number][],
  away: [number, number][],
): Scenario {
  const [x, y] = home[6];
  return {
    ...metadata,
    players: [...lineup('home', home), ...lineup('away', away)],
    ball: { x, y },
    focusId: 7,
    source: 'synthetic',
    sourceLabel: 'Synthetic teaching scenario',
  };
}

export const SCENARIOS: Scenario[] = [
  scenario({
    id: 'wide-overload',
    title: 'Options on the right wing',
    subtitle: 'The striker attacks the near post as the right winger scans',
    description: 'Number 7 receives on the right. Number 9 and weak-side number 11 are near the box. Compare an early delivery, cutting inside and recycling possession.',
    minute: '34:18',
    score: '1–1',
    insight: 'Watch the near-side center back. A small step can change both the low-cross lane and the space at the edge of the box.',
  }, [
    [32, 34], [73, 58], [58, 16], [54, 42], [53, 27], [65, 32],
    [78, 55], [72, 45], [90, 33], [81, 41], [88, 20],
  ], [
    [102, 34], [91, 20], [85, 55], [92, 44], [95, 28], [80, 37],
    [73, 21], [76, 49], [62, 34], [70, 34], [66, 52],
  ]),
  scenario({
    id: 'cross-denied',
    title: 'Crossing lane blocked',
    subtitle: 'The fullback closes in, with space outside the box',
    description: 'A defender stands between the ball and the striker. From this wide position, assess whether carrying the ball can bypass the first line.',
    minute: '42:06',
    score: '0–1',
    insight: 'Compare the direction of the first touch and the release point. The route inside also changes with the blocking defender.',
  }, [
    [32, 34], [74, 61], [60, 15], [55, 43], [56, 27], [65, 33],
    [82, 54], [72, 47], [94, 31], [79, 44], [89, 22],
  ], [
    [102, 33], [92, 22], [88, 52], [95, 37], [98, 29], [82, 47],
    [72, 23], [78, 52], [63, 37], [69, 32], [70, 61],
  ]),
  scenario({
    id: 'double-pressure',
    title: 'Double-teamed by the touchline',
    subtitle: 'Forward space narrows as support appears behind',
    description: 'Number 7 is near the right touchline. Two defenders narrow the inside and forward lanes. Number 2 behind the ball and number 8 centrally provide passing angles.',
    minute: '81:33',
    score: '2–1',
    insight: 'Try the possession objective and observe how safe support options change with each defensive response.',
  }, [
    [32, 34], [72, 61], [60, 17], [54, 40], [55, 27], [66, 36],
    [79, 61], [73, 48], [91, 34], [81, 47], [88, 21],
  ], [
    [102, 34], [93, 20], [82, 62], [90, 47], [96, 30], [83, 54],
    [75, 20], [82, 57], [63, 34], [71, 37], [80, 57],
  ]),
];
