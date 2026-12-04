import type { Player, Point } from '../domain';

export function layoutPlayerMarkers(players: readonly Player[], focusId: number, ball: Point) {
  const placed: { point: Point; radius: number }[] = [{ point: ball, radius: 0.83 }];
  return players.map(player => {
    const radius = player.id === focusId ? 2.05 : 1.65;
    const clear = (point: Point) => point.x >= 0 && point.x <= 105 && point.y >= 0 && point.y <= 68
      && placed.every(other => Math.hypot(point.x - other.point.x, point.y - other.point.y) >= radius + other.radius + 0.4)
      && players.every(other => other.id === player.id || Math.hypot(point.x - other.x, point.y - other.y) >= radius + 0.45);
    // Only the number badge moves. Preserve the player object and its exact position.
    // Search nearby rings first; the 22 badges have ample space on the full pitch.
    for (let ring = 0; ; ring++) {
      for (let spoke = 0; spoke < (ring ? 24 : 1); spoke++) {
        const angle = spoke * Math.PI / 12;
        const point = { x: player.x + ring * 0.5 * Math.cos(angle), y: player.y + ring * 0.5 * Math.sin(angle) };
        if (clear(point)) {
          placed.push({ point, radius });
          return { player, point, radius };
        }
      }
    }
  });
}
