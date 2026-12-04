import type { Player, Point, Scenario, Team } from '../domain';
import type { AiSession } from '../ai/contracts';
import { ROLES } from '../ai/schema.ts';

export interface IntakeBoardInput {
  players: Player[];
  focusId: number | null;
}

export interface IntakeBoardDraft extends IntakeBoardInput {
  placedIds: number[];
}

export function newIntakeBoard(): IntakeBoardDraft {
  return {
    players: [
      { id: 7, number: 7, team: 'home', role: 'W', x: 78, y: 56 },
      { id: 9, number: 9, team: 'home', role: 'ST', x: 90, y: 30 },
      { id: 2, number: 2, team: 'home', role: 'FB', x: 65, y: 55 },
      { id: 103, number: 3, team: 'away', role: 'FB', x: 83, y: 50 },
      { id: 105, number: 5, team: 'away', role: 'CB', x: 92, y: 38 },
      { id: 106, number: 6, team: 'away', role: 'CM', x: 75, y: 39 },
    ],
    placedIds: [], focusId: null,
  };
}

export function placeBoardPlayer(board: IntakeBoardDraft, id: number, point: Point): IntakeBoardDraft {
  return { ...board,
    players: board.players.map(player => player.id === id ? { ...player, x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 } : player),
    placedIds: [...new Set([...board.placedIds, id])],
  };
}

export function setBoardCarrier(board: IntakeBoardDraft, id: number | null): IntakeBoardDraft {
  return { ...board, focusId: id, placedIds: id === null ? board.placedIds : [...new Set([...board.placedIds, id])] };
}

export function removeBoardPlayer(board: IntakeBoardDraft, id: number): IntakeBoardDraft {
  return { players: board.players.filter(player => player.id !== id), placedIds: board.placedIds.filter(placed => placed !== id), focusId: board.focusId === id ? null : board.focusId };
}

export function addBoardPlayer(board: IntakeBoardDraft, team: Team): IntakeBoardDraft {
  const lineup = board.players.filter(player => player.team === team);
  if (lineup.length >= 11) return board;
  const number = Array.from({ length: 99 }, (_, index) => index + 1).find(n => !lineup.some(player => player.number === n))!;
  const id = Math.max(0, ...board.players.map(player => player.id)) + 1;
  const role = lineup.filter(player => player.role !== 'GK').length >= 10 ? 'GK' : 'CM';
  return { ...board, players: [...board.players, { id, number, team, role, x: team === 'home' ? 45 : 60, y: 20 + lineup.length * 3 }] };
}

export function intakeBoardInput(board?: IntakeBoardDraft): IntakeBoardInput | undefined {
  if (!board?.placedIds.length) return undefined;
  return validateIntakeBoard({ players: board.players.filter(player => board.placedIds.includes(player.id)), focusId: board.focusId });
}

export function intakeBoardScene(board: IntakeBoardDraft): Scenario {
  const carrier = board.players.find(player => player.id === board.focusId);
  return { id: 'coach-sketch', title: 'Starting positions', subtitle: 'Coach sketch', description: 'Optional starting positions',
    source: 'synthetic', sourceLabel: 'Coach sketch', players: board.players,
    ball: carrier ? { x: carrier.x, y: carrier.y } : { x: 52.5, y: 34 }, focusId: board.focusId ?? -1,
    minute: '—', score: '—', insight: 'Home attacks right',
  };
}

export function validateIntakeBoard(raw: unknown): IntakeBoardInput | undefined {
  if (raw === undefined || raw === null) return undefined;
  const board = raw as IntakeBoardInput;
  if (!Array.isArray(board.players) || board.players.length < 1 || board.players.length > 22) throw new Error('The board needs 1–22 placed players.');
  const players = board.players.map(player => {
    if (!player || !Number.isSafeInteger(player.id) || player.id < 1
      || !Number.isInteger(player.number) || player.number < 1 || player.number > 99
      || !['home', 'away'].includes(player.team) || !ROLES.some(role => role === player.role)
      || !Number.isFinite(player.x) || player.x < 0 || player.x > 105
      || !Number.isFinite(player.y) || player.y < 0 || player.y > 68) throw new Error('Invalid player on the starting board.');
    const { id, number, team, role, x, y } = player;
    return { id, number, team, role, x, y };
  });
  if (new Set(players.map(player => player.id)).size !== players.length) throw new Error('Board player IDs must be unique.');
  for (const team of ['home', 'away']) {
    const lineup = players.filter(player => player.team === team);
    if (lineup.length > 11 || lineup.filter(player => player.role === 'GK').length > 1 || lineup.filter(player => player.role !== 'GK').length > 10
      || new Set(lineup.map(player => player.number)).size !== lineup.length) throw new Error('Use unique shirt numbers, at most ten outfield players and one goalkeeper per team.');
  }
  if (board.focusId !== null && !players.some(player => player.id === board.focusId && player.team === 'home')) throw new Error('Choose a placed home player as the ball carrier.');
  return { players, focusId: board.focusId };
}

export function assertIntakeBoardPreserved(session: AiSession, board: IntakeBoardInput) {
  for (const team of ['home', 'away']) {
    const lineup = session.scene.players.filter(player => player.team === team);
    if (new Set(lineup.map(player => player.number)).size !== lineup.length) throw new Error(`Use unique shirt numbers on ${team}; do not duplicate a coach-sketched player under a different ID.`);
  }
  for (const placed of board.players) {
    const player = session.scene.players.find(player => player.id === placed.id);
    if (!player || player.team !== placed.team || player.number !== placed.number || player.role !== placed.role
      || Math.abs(player.x - placed.x) > 1e-6 || Math.abs(player.y - placed.y) > 1e-6) {
      throw new Error(`Preserve the coach's board player exactly: ${JSON.stringify(placed)}. Generate programs for these starting positions.`);
    }
  }
  if (board.focusId !== null) {
    const carrier = board.players.find(player => player.id === board.focusId)!;
    if (session.scene.focusId !== carrier.id || Math.hypot(session.scene.ball.x - carrier.x, session.scene.ball.y - carrier.y) > 1e-6) {
      throw new Error(`Keep home #${carrier.number} (id=${carrier.id}) on the ball at (${carrier.x}, ${carrier.y}) as set by the coach.`);
    }
  }
}

export function intakeBoardFact(board: IntakeBoardInput): string {
  return `Coach-sketched starting positions: ${board.players.map(player => `${player.team} #${player.number} at (${player.x}, ${player.y})${player.id === board.focusId ? ', on the ball' : ''}`).join('; ')}. These are a coaching sketch, not measured tracking data.`;
}
