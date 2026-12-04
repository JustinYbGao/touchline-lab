import { useState } from 'react';
import { Check, Move, Plus, RotateCcw, Trash2 } from 'lucide-react';
import Pitch from '../../components/Pitch';
import type { Player, Team } from '../../domain';
import { ROLES } from '../../ai/schema';
import { addBoardPlayer, intakeBoardScene, newIntakeBoard, placeBoardPlayer, removeBoardPlayer, setBoardCarrier, type IntakeBoardDraft } from '../intake-board';
import { PitchStage } from './FootballVisuals';

const ROLE_LABELS: Record<string, string> = { GK: 'Goalkeeper', CB: 'Centre-back', FB: 'Full-back', CM: 'Midfielder', W: 'Winger', ST: 'Striker' };

export function IntakeBoard({ value, onChange, busy }: { value?: IntakeBoardDraft; onChange: (board: IntakeBoardDraft) => void; busy: boolean }) {
  const board = value ?? newIntakeBoard();
  const [selectedId, setSelectedId] = useState(7);
  const selected = board.players.find(player => player.id === selectedId) ?? board.players[0];
  const scene = intakeBoardScene(board);
  const count = board.placedIds.length;

  function editPlayer(patch: Partial<Pick<Player, 'number' | 'role'>>) {
    if (!selected) return;
    onChange({ ...board, players: board.players.map(player => player.id === selected.id ? { ...player, ...patch } : player) });
  }
  function add(team: Team) {
    const next = addBoardPlayer(board, team);
    setSelectedId(next.players[next.players.length - 1].id);
    onChange(next);
  }

  return <aside className="coach-card intake-board" aria-label="Sketch the starting positions">
    <div className="intake-board-heading"><div><p className="coach-kicker">Show the moment</p><h2>Set the positions</h2></div><span className={`intake-board-status ${count ? 'has-positions' : ''}`}>{count ? `${count} set` : 'Optional'}</span></div>
    <p className="intake-board-hint"><Move size={14} /> Drag the players that matter. AI fills the rest.</p>
    <div className="intake-board-possession"><label htmlFor="intake-ball-carrier">Who has the ball?</label><select id="intake-ball-carrier" value={board.focusId ?? ''} disabled={busy}
      onChange={event => onChange(setBoardCarrier(board, event.target.value ? Number(event.target.value) : null))}>
      <option value="">Choose a home player</option>{board.players.filter(player => player.team === 'home').map(player => <option key={player.id} value={player.id}>Home #{player.number} · {ROLE_LABELS[player.role]}</option>)}
    </select></div>
    <PitchStage><Pitch scenario={scene} compact editable={!busy} paths={false} placedIds={board.placedIds} selectedId={selected?.id}
      showBall={board.focusId !== null} onSelect={setSelectedId} onMove={(id, point) => onChange(placeBoardPlayer(board, id, point))} /></PitchStage>
    <div className="intake-board-legend"><span><i />Your positions</span><span><i />Suggestions</span>
      <button type="button" disabled={busy || !board.players.length || count === board.players.length} onClick={() => onChange({ ...board, placedIds: board.players.map(player => player.id) })}>Use all positions</button>
    </div>
    <details className="coach-disclosure intake-board-lineup"><summary>Edit players <span>Shirts, roles & teams</span></summary>
      <fieldset disabled={busy}>
        {selected && <><label>Player<select aria-label="Player to edit" value={selected.id} onChange={event => setSelectedId(Number(event.target.value))}>
          {board.players.map(player => <option key={player.id} value={player.id}>{player.team === 'home' ? 'Home' : 'Away'} #{player.number} · {ROLE_LABELS[player.role]}</option>)}
        </select></label><div className="intake-board-player-fields"><label>Shirt<select aria-label="Shirt number" value={selected.number} onChange={event => editPlayer({ number: Number(event.target.value) })}>
          {Array.from({ length: 99 }, (_, index) => index + 1).filter(number => !board.players.some(player => player.team === selected.team && player.id !== selected.id && player.number === number)).map(number => <option key={number}>{number}</option>)}
        </select></label><label>Role<select aria-label="Player role" value={selected.role} onChange={event => editPlayer({ role: event.target.value })}>
          {ROLES.map(role => <option key={role} value={role} disabled={role === 'GK'
            ? board.players.some(player => player.team === selected.team && player.id !== selected.id && player.role === 'GK')
            : selected.role === 'GK' && board.players.filter(player => player.team === selected.team && player.role !== 'GK').length >= 10}>{ROLE_LABELS[role]}</option>)}
        </select></label><button className="intake-board-remove" type="button" aria-label={`Remove ${selected.team} player ${selected.number}`} onClick={() => onChange(removeBoardPlayer(board, selected.id))}><Trash2 size={16} /></button></div></>}
        <div className="intake-board-add"><button type="button" disabled={board.players.filter(player => player.team === 'home').length >= 11} onClick={() => add('home')}><Plus size={14} />Home player</button><button type="button" disabled={board.players.filter(player => player.team === 'away').length >= 11} onClick={() => add('away')}><Plus size={14} />Opponent</button></div>
      </fieldset>
    </details>
    <div className="intake-board-footer"><p role="status">{count ? <><Check size={13} />{count} position{count === 1 ? '' : 's'} will go to AI with your text.</> : 'Only positions you set are sent to AI.'}</p><button type="button" disabled={busy || !value} onClick={() => { onChange(newIntakeBoard()); setSelectedId(7); }}><RotateCcw size={13} />Reset</button></div>
  </aside>;
}
