import { useId, useMemo, useRef, useState } from 'react';
import type { Frame, Plan, Point, Scenario, Simulation } from '../domain';
import { layoutPlayerMarkers } from './playerMarkers';
import './Pitch.css';

interface Props {
  scenario: Scenario;
  frame?: Frame;
  simulation?: Pick<Simulation, 'frames'>;
  plan?: Plan;
  editable?: boolean;
  compact?: boolean;
  paths?: boolean;
  teamPaths?: boolean;
  framing?: 'full' | 'players';
  onMove?: (id: number, point: Point) => void;
  onSelect?: (id: number) => void;
  selectedId?: number;
  placedIds?: number[];
  showBall?: boolean;
}

export default function Pitch({ scenario, frame, simulation, plan, editable = false, compact = false, paths = true, teamPaths = false, framing = 'full', onMove, onSelect, selectedId, placedIds, showBall = true }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const prefix = useId().replaceAll(':', '');
  const [drag, setDrag] = useState<{ id: number; point: Point; offset: Point } | null>(null);
  const players = frame?.players ?? scenario.players;
  const restingBall = frame?.ball ?? scenario.ball;
  const carrier = players.find(player => player.id === scenario.focusId);
  const ball = !frame && drag?.id === carrier?.id && carrier
    ? { x: restingBall.x + drag!.point.x - carrier.x, y: restingBall.y + drag!.point.y - carrier.y } : restingBall;
  const markers = layoutPlayerMarkers(players.map(player => drag?.id === player.id ? { ...player, ...drag.point } : player), scenario.focusId, ball);
  const displaced = markers.filter(({ player, point }) => Math.hypot(player.x - point.x, player.y - point.y) > .01);
  let viewBox = '-5 -5 115 78';
  if (framing === 'players') {
    const points = [...players, ...markers.map(marker => marker.point), ball];
    const x0 = Math.min(...points.map(point => point.x)), x1 = Math.max(...points.map(point => point.x));
    const y0 = Math.min(...points.map(point => point.y)), y1 = Math.max(...points.map(point => point.y));
    const width = Math.min(115, Math.max(48, x1 - x0 + 16));
    const height = Math.min(78, Math.max(32, y1 - y0 + 16));
    viewBox = `${Math.max(-5, Math.min(110 - width, (x0 + x1 - width) / 2))} ${Math.max(-5, Math.min(73 - height, (y0 + y1 - height) / 2))} ${width} ${height}`;
  }
  const color = '#c2fa89';
  const pointAt = (event: React.PointerEvent): Point => {
    const node = svg.current!;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(node.getScreenCTM()!.inverse());
  };
  const moveTo = (event: React.PointerEvent, offset: Point): Point => {
    const point = pointAt(event);
    return { x: Math.max(1, Math.min(104, point.x - offset.x)), y: Math.max(1, Math.min(67, point.y - offset.y)) };
  };
  const traces = useMemo(() => {
    const frames = simulation?.frames ?? [];
    const teammates = teamPaths && frames.length ? frames[0].players.filter(player =>
      player.team === 'home' && player.id !== scenario.focusId) : [];
    const pathFor = (id: number) => frames.map(frame => frame.players.find(player => player.id === id))
      .flatMap(player => player ? [player] : []);
    return {
      focus: pathFor(scenario.focusId).map(({ x, y }) => `${x},${y}`).join(' '),
      ball: frames.map(frame => `${frame.ball.x},${frame.ball.y}`).join(' '),
      teammates: teammates.flatMap(({ id, x, y }) => {
        const path = pathFor(id);
        return path.some(player => Math.hypot(x - player.x, y - player.y) > .5)
          ? [{ id, trace: path.map(player => `${player.x},${player.y}`).join(' ') }] : [];
      }),
    };
  }, [scenario.focusId, simulation, teamPaths]);
  return <div className={`pitch-wrap ${compact ? 'compact' : ''}`}>
    <svg ref={svg} className={`pitch ${editable ? 'editable' : ''}`} viewBox={viewBox} role={editable ? 'group' : 'img'} aria-label={editable ? 'Football tactics board; drag players or use arrow keys to adjust positions' : 'Football tactics board'} data-testid="pitch">
      <defs>
        <pattern id={`${prefix}-grid`} width="10.5" height="68" patternUnits="userSpaceOnUse"><rect width="5.25" height="68" fill="#fff" opacity=".023" /></pattern>
        <radialGradient id={`${prefix}-glow`}><stop stopColor="#245547" /><stop offset="1" stopColor="#173b32" /></radialGradient>
        <marker id={`${prefix}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill={color} /></marker>
      </defs>
      <rect className="pitch-surround" x="-5" y="-5" width="115" height="78" rx="2" fill="#12332b" />
      <rect className="pitch-grass" width="105" height="68" fill={`url(#${prefix}-glow)`} />
      <rect width="105" height="68" fill={`url(#${prefix}-grid)`} />
      <g className="pitch-markings" stroke="#b8d5c5" strokeWidth=".22" opacity=".45" fill="none">
        <rect width="105" height="68" />
        <path d="M52.5 0V68" />
        <circle cx="52.5" cy="34" r="9.15" /><circle cx="52.5" cy="34" r=".3" fill="#b8d5c5" />
        <path d="M0 13.84H16.5V54.16H0M105 13.84H88.5V54.16H105M0 24.84H5.5V43.16H0M105 24.84H99.5V43.16H105" />
        <path d="M16.5 26.7A9.15 9.15 0 0 1 16.5 41.3M88.5 26.7A9.15 9.15 0 0 0 88.5 41.3" />
        <circle cx="11" cy="34" r=".3" fill="#b8d5c5" /><circle cx="94" cy="34" r=".3" fill="#b8d5c5" />
        <path d="M0 30.34H-2V37.66H0M105 30.34H107V37.66H105" strokeWidth=".5" />
        <path d="M0 1A1 1 0 0 0 1 0M104 0A1 1 0 0 0 105 1M105 67A1 1 0 0 0 104 68M1 68A1 1 0 0 0 0 67" />
      </g>
      {!compact && <g fill="#a8c6b5" opacity=".45" fontSize="1.55" fontFamily="monospace"><text x="1" y="-2">105 × 68 m</text><text x="81" y="72">Attack →</text></g>}
      {paths && simulation && <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {traces.teammates.map(({ id, trace }) => <polyline key={id} points={trace} stroke="#b9df98" opacity=".29" strokeWidth=".37" />)}
        <polyline points={traces.focus} stroke={color} opacity=".35" strokeWidth=".6" />
        <polyline points={traces.ball} stroke="#f4e4a4" opacity=".6" strokeWidth=".35" strokeDasharray="1 .8" />
      </g>}
      {paths && plan && !frame && <g stroke={color} opacity=".65" fill="none">
        <path d={`M${scenario.ball.x} ${scenario.ball.y}L${plan.target.x} ${plan.target.y}`} strokeWidth=".35" strokeDasharray="1.2 1" markerEnd={`url(#${prefix}-arrow)`} />
        <circle cx={plan.target.x} cy={plan.target.y} r="2.6" strokeWidth=".25" />
      </g>}
      <g pointerEvents="none">
        {displaced.map(({ player, point }) => <g key={player.id} stroke={player.team === 'home' ? color : '#86a9db'}>
          <line x1={player.x} y1={player.y} x2={point.x} y2={point.y} strokeWidth=".2" opacity=".8" />
          <circle data-testid={`position-${player.id}`} cx={player.x} cy={player.y} r=".4" fill={player.team === 'home' ? color : '#86a9db'} strokeWidth=".15" />
        </g>)}
      </g>
      {!compact && markers.filter(({ player }) => player.id === scenario.focusId).map(({ player, point }) =>
        <g key={player.id} transform={`translate(${point.x}, ${point.y + 4.5})`} pointerEvents="none"><rect x="-5.5" y="-1.2" width="11" height="2.5" rx="1.1" fill="#152c24" /><text textAnchor="middle" dominantBaseline="central" fill={color} fontSize="1.45">Focus</text></g>)}
      {markers.map(({ player, point, radius }) => {
        const focus = player.id === scenario.focusId;
        const home = player.team === 'home';
        const suggested = placedIds !== undefined && !placedIds.includes(player.id);
        const label = `${home ? 'Home' : 'Away'} ${player.number} · ${player.role}${suggested ? ' · Suggested position' : ''}${editable ? ' · Drag or use arrow keys to reposition' : ''}`;
        return <g key={player.id} transform={`translate(${player.x}, ${player.y})`} className={`player ${editable ? 'draggable' : ''}`} data-testid={`player-${player.id}`}
          data-suggested={suggested || undefined} tabIndex={editable ? 0 : undefined} role={editable ? 'button' : undefined} aria-label={editable ? label : undefined}
          onKeyDown={event => {
            if (!editable) return;
            const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
            if (delta) {
              event.preventDefault();
              onSelect?.(player.id);
              onMove?.(player.id, { x: Math.max(1, Math.min(104, player.x + delta[0])), y: Math.max(1, Math.min(67, player.y + delta[1])) });
            } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect?.(player.id); }
          }}
          onPointerDown={event => {
            if (!editable) return;
            event.preventDefault();
            onSelect?.(player.id);
            event.currentTarget.setPointerCapture(event.pointerId);
            const pointer = pointAt(event);
            setDrag({ id: player.id, point: { x: player.x, y: player.y }, offset: { x: pointer.x - player.x, y: pointer.y - player.y } });
          }}
          onPointerMove={event => { if (drag?.id === player.id) setDrag({ ...drag, point: moveTo(event, drag.offset) }); }}
          onPointerUp={event => {
            if (drag?.id !== player.id) return;
            const point = moveTo(event, drag.offset);
            const start = players.find(item => item.id === player.id)!;
            event.currentTarget.releasePointerCapture(event.pointerId);
            setDrag(null);
            if (Math.hypot(point.x - start.x, point.y - start.y) > .1) onMove?.(player.id, point);
          }}
          onPointerCancel={() => setDrag(null)}>
          <title>{label}</title>
          <g className="player-marker" transform={`translate(${point.x - player.x}, ${point.y - player.y})`}>
            {selectedId === player.id && <circle r="3.7" fill="none" stroke="#fff" strokeWidth=".25" opacity=".85" />}
            {focus && <><circle r="3.5" fill={color} opacity=".12" /><circle r="2.8" fill="none" stroke={color} strokeWidth=".15" strokeDasharray=".7 .5" /></>}
            <circle r={radius} fill={home ? color : '#86a9db'} stroke={home ? '#e3ffbe' : '#bed3ee'} strokeWidth=".23" />
            <text textAnchor="middle" dominantBaseline="central" fill={home ? '#203a29' : '#1a304e'} fontWeight="750" fontSize={focus ? '2.1' : '1.7'}>{player.number}</text>
          </g>
        </g>;
      })}
      {showBall && <g data-testid="pitch-ball" transform={`translate(${ball.x}, ${ball.y})`} pointerEvents="none"><circle r=".83" fill="#f2ead2" stroke="#173b32" strokeWidth=".25" /><circle r=".25" fill="#555846" /></g>}
    </svg>
    {displaced.length > 0 && <p className="pitch-marker-note">Number badges are spaced for clarity; dots show exact positions.</p>}
  </div>;
}
