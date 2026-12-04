import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { fixture } from '../ai/fixtures';
import Pitch from './Pitch';

it('renders separate badges with position anchors without changing the replay coordinates', () => {
  const { scene } = fixture();
  const frame = { time: 2.6, ball: scene.ball, ownerId: scene.focusId, players: structuredClone(scene.players) };
  for (const id of [4, 13]) Object.assign(frame.players.find(player => player.id === id)!, { x: 94, y: 36.5 });
  const before = structuredClone(frame);
  const html = renderToStaticMarkup(<Pitch scenario={scene} frame={frame} compact />);
  expect(html.match(/class="player-marker"/g)).toHaveLength(22);
  for (const id of [4, 13]) {
    expect(html).toContain(`transform="translate(94, 36.5)" class="player " data-testid="player-${id}"`);
    expect(html).toContain(`data-testid="position-${id}"`);
  }
  expect(html).toContain('dots show exact positions');
  expect(frame).toEqual(before);
});

it('draws the focus caption behind player badges so it cannot hide a nearby number', () => {
  const html = renderToStaticMarkup(<Pitch scenario={fixture().scene} />);
  expect(html).toContain('>Focus</text>');
  expect(html.indexOf('>Focus</text>')).toBeLessThan(html.indexOf('class="player-marker"'));
});
