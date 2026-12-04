import { afterEach, expect, it, vi } from 'vitest';
import { fixture } from '../ai/fixtures';
import { createSituation } from './client';
import { addBoardPlayer, intakeBoardInput, intakeBoardScene, newIntakeBoard, placeBoardPlayer, removeBoardPlayer, setBoardCarrier, validateIntakeBoard } from './intake-board';
import { parseIntake } from './validation';
import { intakeTurnText, restoreIntakes, type IntakeDraft } from './ui/workflow';

afterEach(() => vi.unstubAllGlobals());

it('sends only coach-placed positions, never the untouched starter layout', () => {
  const initial = newIntakeBoard();
  expect(intakeBoardInput(initial)).toBeUndefined();
  const moved = placeBoardPlayer(initial, 103, { x: 80.23, y: 51.38 });
  expect(intakeBoardInput(moved)).toEqual({ players: [{ id: 103, number: 3, team: 'away', role: 'FB', x: 80.2, y: 51.4 }], focusId: null });
  expect(initial.placedIds).toEqual([]);
  expect(initial.players.find(player => player.id === 103)?.x).toBe(83);
});

it('keeps the ball on a selected carrier while moving, and clears possession when removing that player', () => {
  const board = placeBoardPlayer(setBoardCarrier(newIntakeBoard(), 7), 7, { x: 82, y: 59 });
  expect(intakeBoardScene(board)).toMatchObject({ focusId: 7, ball: { x: 82, y: 59 } });
  expect(intakeBoardInput(board)?.players).toHaveLength(1);
  const removed = removeBoardPlayer(board, 7);
  expect(removed.focusId).toBeNull();
  expect(intakeBoardInput(removed)).toBeUndefined();
  expect(intakeBoardInput(newIntakeBoard())).toBeUndefined();
});

it('adds distinct identities without confirming a suggested starting position', () => {
  let board = newIntakeBoard();
  for (let i = 0; i < 10; i++) board = addBoardPlayer(board, 'home');
  expect(board.players.filter(player => player.team === 'home')).toHaveLength(11);
  expect(board.players.filter(player => player.team === 'home' && player.role === 'GK')).toHaveLength(1);
  expect(() => validateIntakeBoard({ players: board.players, focusId: null })).not.toThrow();
  expect(intakeBoardInput(board)).toBeUndefined();
});

it('preserves separate text, board and clarification drafts when cases are restored', () => {
  const board = placeBoardPlayer(newIntakeBoard(), 103, { x: 79, y: 52 });
  const draft: IntakeDraft = { purpose: 'half-time-adjustment', value: 'Make the support run earlier.', board,
    messages: [{ id: 'q', role: 'assistant', text: 'Who is on the ball?', revisionId: null }] };
  const saved = JSON.parse(JSON.stringify({ '': draft, 'other-case': { ...draft, board: newIntakeBoard(), value: 'A different situation.' } }));
  const restored = restoreIntakes(saved, null);
  expect(restored['']).toEqual(draft);
  expect(intakeBoardInput(restored['other-case'].board)).toBeUndefined();
});

it('allows a changed board alone to answer a clarification, but not to start an unexplained case or resubmit unchanged', () => {
  const board = placeBoardPlayer(newIntakeBoard(), 103, { x: 79, y: 52 });
  const draft: IntakeDraft = { purpose: 'match-preparation', value: '', messages: [], board };
  expect(intakeTurnText(draft)).toBe('');
  const clarification = { ...draft, submittedBoard: intakeBoardInput(board), messages: [{ id: 'q', role: 'assistant' as const, text: 'Who is on the ball?', revisionId: null }] };
  expect(intakeTurnText(clarification)).toBe('');
  expect(intakeTurnText({ ...clarification, board: setBoardCarrier(board, 7) })).toContain('updated the starting board');
  expect(intakeTurnText({ ...clarification, board: newIntakeBoard() })).toContain('updated the starting board');
  expect(intakeTurnText({ ...clarification, value: '  Our winger.  ' })).toBe('Our winger.');
});

it('rejects malformed positions, duplicate shirts and an unplaced or away carrier', () => {
  const players = newIntakeBoard().players;
  for (const invalid of [
    { players: [{ ...players[0], x: 106 }], focusId: 7 },
    { players: [{ ...players[0], y: NaN }], focusId: 7 },
    { players: [players[0], { ...players[1], number: 7 }], focusId: 7 },
    { players, focusId: 999 }, { players, focusId: 103 },
  ]) expect(() => validateIntakeBoard(invalid)).toThrow();
});

it('rejects a valid AI scene that changes a coach placement or possession, and records preserved sketch provenance', () => {
  const session = fixture();
  const board = { players: fixture().scene.players.filter(player => [2, 3, 13].includes(player.id)), focusId: 2 };
  session.scene.players.forEach(player => { player.vx = 0; player.vy = 0; });
  const raw = { session, message: 'Draft', questions: [], constraints: [], resources: null };
  const accepted = parseIntake(raw, board);
  expect(accepted.session?.facts.join(' ')).toContain('Coach-sketched starting positions');
  expect(parseIntake(accepted, board).session?.facts).toEqual(accepted.session?.facts);
  for (const patch of [{ x: 27 }, { number: 99 }, { role: 'W' }]) {
    const changed = structuredClone(raw);
    Object.assign(changed.session.scene.players.find(player => player.id === 13)!, patch);
    expect(() => parseIntake(changed, board)).toThrow("Preserve the coach's board player exactly");
  }
  const wrongCarrier = structuredClone(raw);
  wrongCarrier.session.scene.focusId = 3;
  wrongCarrier.session.scene.ball = { x: 30, y: 20 };
  expect(() => parseIntake(wrongCarrier, board)).toThrow('on the ball');
  const duplicate = structuredClone(raw);
  duplicate.session.scene.players.find(player => player.id === 5)!.number = 2;
  expect(() => parseIntake(duplicate, board)).toThrow('unique shirt numbers');
  const fullFacts = { ...raw, session: { ...session, facts: Array.from({ length: 30 }, (_, index) => `Coach observation ${index}`) } };
  expect(() => parseIntake(fullFacts, board)).toThrow('Consolidate the coach facts');
  expect(fullFacts.session.facts).toHaveLength(30);
  expect(parseIntake({ ...raw, session: null, questions: ['Does the sketch or text show the current position?'] }, board).session).toBeNull();
});

it('transports the sketch on clarification turns and independently refuses moved positions in a client response', async () => {
  const session = fixture();
  const board = { players: fixture().scene.players.filter(player => [2, 13].includes(player.id)), focusId: 2 };
  session.scene.players.forEach(player => { player.vx = 0; player.vy = 0; });
  const response = { session, message: 'Draft', questions: [], constraints: [], resources: null };
  const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(response));
  vi.stubGlobal('fetch', upstream);
  const conversation = [{ id: 'question', role: 'assistant' as const, text: 'What should change?', revisionId: null }];
  await createSituation('Look up before shooting.', 'match-preparation', undefined, conversation, board);
  expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toMatchObject({ board, conversation });
  const changed = structuredClone(response);
  changed.session.scene.players.find(player => player.id === 13)!.y += 1;
  upstream.mockResolvedValueOnce(Response.json(changed));
  await expect(createSituation('Look up before shooting.', 'match-preparation', undefined, [], board)).rejects.toThrow("Preserve the coach's board player exactly");
});
