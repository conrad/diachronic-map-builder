import { describe, expect, it } from 'vitest';
import { startOf } from './dates.ts';
import { fixtureMap } from './fixture.ts';
import { focusOf } from './focus.ts';
import { drawnScene, type Scene, sceneAt, sceneOfAll } from './scene.ts';

const point = (id: string, start: string, extra: object = {}) => ({
  id,
  label: id,
  at: [0.5, 0.5] as [number, number],
  start,
  ...extra,
});
const input = {
  territories: [],
  points: [
    point('old', '10 CE'),
    point('returns', '10 CE'),
    point('returns-home', '40 CE', { parent: 'returns' }),
    point('new', '30 CE'),
    point('late', '90 CE'),
  ],
  edges: [
    { id: 'old-new', from: 'old', to: 'new', start: '30 CE', visibility: 'focus' as const },
    { id: 'old-returns', from: 'old', to: 'returns', start: '10 CE' },
  ],
};
const map = fixtureMap({ ...input, clearAfter: 10 });
const year = (y: number) => startOf({ year: y });
const ids = (scene: Scene) => scene.points.map(({ point }) => point.id);
const drawn = (time: number, selected: string | null = null) => {
  const scene = sceneAt(map, time);
  return drawnScene(scene, focusOf(map, scene, selected)?.related);
};

describe('clearing old points', () => {
  it('keeps everything on a map without clearAfter', () => {
    const scene = sceneAt(fixtureMap(input), year(80));
    expect(scene.points.some(({ cleared }) => cleared)).toBe(false);
  });

  it('takes a point off the map after that many years without news', () => {
    expect(ids(drawn(year(20) - 0.01))).toEqual(['old', 'returns']);
    expect(ids(drawn(year(20)))).toEqual([]);
  });

  it('brings a point back for a milestone, counting again from there', () => {
    expect(ids(drawn(year(39)))).toEqual(['new']);
    expect(ids(drawn(year(40)))).toEqual(['returns']);
    expect(ids(drawn(year(50)))).toEqual([]);
  });

  it('fades a point out while playing', () => {
    // The default exit fade is 400 ms: 0.4 years at 1 year per second.
    const at = (time: number) => sceneAt(map, time, 1).points.find((p) => p.point.id === 'old');
    expect(at(year(20) + 0.1)?.cleared).toBe(false);
    expect(at(year(20) + 0.1)?.visual.opacity).toBeLessThan(1);
    expect(at(year(20) + 0.5)?.cleared).toBe(true);
  });

  it('brings back the points a selection is connected to, with the lines between them', () => {
    expect(ids(drawn(year(35), 'new'))).toEqual(['old', 'new']);
    expect(ids(drawn(year(80), 'returns'))).toEqual(['old', 'returns', 'returns-home']);
    expect(drawn(year(80), 'returns').edges.map(({ edge }) => edge.id)).toEqual(['old-returns']);
  });

  it('hides a line with a cleared end, but still draws one to an arriving point', () => {
    expect(drawn(year(15)).edges).toHaveLength(1);
    expect(drawn(year(45)).edges).toEqual([]);
    const arriving = drawnScene(sceneAt(map, year(30) + 0.1, 1));
    expect(ids(arriving)).toEqual(['new']);
    expect(arriving.edges.map(({ edge }) => edge.id)).toEqual(['old-new']);
  });

  it('shows every point at once with nothing cleared', () => {
    expect(ids(drawnScene(sceneOfAll(map)))).toEqual(['old', 'returns', 'new', 'late']);
  });
});
