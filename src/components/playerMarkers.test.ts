import { describe, expect, it } from 'vitest';
import type { Player, Point } from '../domain';
import { fixture } from '../ai/fixtures';
import { layoutPlayerMarkers } from './playerMarkers';

function expectReadable(players: Player[], ball: Point, focusId = 2) {
  const markers = layoutPlayerMarkers(players, focusId, ball);
  expect(markers.map(({ player }) => player.id)).toEqual(players.map(player => player.id));
  for (let i = 0; i < markers.length; i++) {
    const { point, radius } = markers[i];
    expect(point.x - radius).toBeGreaterThanOrEqual(-5);
    expect(point.x + radius).toBeLessThanOrEqual(110);
    expect(point.y - radius).toBeGreaterThanOrEqual(-5);
    expect(point.y + radius).toBeLessThanOrEqual(73);
    expect(Math.hypot(point.x - ball.x, point.y - ball.y)).toBeGreaterThanOrEqual(radius + 0.83);
    for (const other of markers.slice(i + 1)) {
      expect(Math.hypot(point.x - other.point.x, point.y - other.point.y)).toBeGreaterThanOrEqual(radius + other.radius);
    }
  }
  return markers;
}

describe('readable player markers', () => {
  it('shows both numbers when opposing players occupy the same position', () => {
    const { scene } = fixture();
    Object.assign(scene.players.find(player => player.id === 13)!, scene.players[3], { id: 13, number: 2, team: 'away' });
    const players = scene.players.filter(player => player.id === 4 || player.id === 13);
    const before = structuredClone(players);
    const markers = expectReadable(players, scene.ball);
    expect(players).toEqual(before);
    expect(markers.map(({ player }) => player)).toEqual(before);
    expect(layoutPlayerMarkers(players, 2, scene.ball)).toEqual(markers);
  });

  it.each([{ x: 0, y: 0 }, { x: 105, y: 68 }, { x: 52.5, y: 34 }])('keeps a crowded group readable at $x, $y', ball => {
    const players = fixture().scene.players.map(player => ({ ...player, ...ball }));
    expectReadable(players, ball);
  });

  it('leaves isolated markers at their actual positions', () => {
    const players = fixture().scene.players.slice(0, 4);
    const markers = layoutPlayerMarkers(players, 2, { x: 80, y: 50 });
    for (const { player, point } of markers) expect(point).toEqual({ x: player.x, y: player.y });
  });
});
