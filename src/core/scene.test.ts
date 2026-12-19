import { describe, expect, it } from 'vitest';
import { startOf } from './dates.ts';
import { fixtureMap } from './fixture.ts';
import { sceneAt } from './scene.ts';

const map = fixtureMap();
const year = (y: number) => startOf({ year: y });
const pointIds = (time: number, speed?: number) => sceneAt(map, time, speed).points.map((p) => p.point.id);

describe('lifetimes', () => {
  it('shows an item from the start of its first date through the end of its last', () => {
    expect(pointIds(year(-50) - 0.01)).toEqual([]);
    expect(pointIds(year(-50))).toEqual(['a', 'b']);
    expect(pointIds(year(51) - 0.01)).toEqual(['a', 'b']);
    expect(pointIds(year(51))).toEqual(['b']);
  });
});

describe('real-time animations', () => {
  it('are already settled when paused or scrubbing', () => {
    expect(sceneAt(map, year(-50)).points[0]?.visual.opacity).toBe(1);
  });

  it('run at the same real speed whatever the playback speed', () => {
    for (const speed of [1, 10, 500]) {
      const halfSecondIn = year(-50) + speed * 0.5;
      const visible = sceneAt(fixtureMap({ points: [{ ...pointA, end: undefined }] }), halfSecondIn, speed);
      expect(visible.points[0]?.visual.opacity).toBeCloseTo(0.5);
    }
  });

  it('keep an item on screen while it leaves', () => {
    // The default exit fade is 400ms: 4 years at 10 years per second.
    expect(pointIds(year(51) + 2, 10)).toEqual(['a', 'b']);
    expect(pointIds(year(51) + 5, 10)).toEqual(['b']);
  });
});

const pointA = {
  id: 'a',
  label: 'A',
  at: [0.25, 0.5] as [number, number],
  start: '50 BCE',
  enter: { preset: 'fade' as const, ms: 1000, easing: 'linear' as const },
};

describe('timeline-time animations', () => {
  it('scrub, and ignore playback', () => {
    for (const speed of [0, 10]) {
      expect(sceneAt(map, year(-20) + 5, speed).edges[0]?.visual.drawn).toBeCloseTo(0.5);
    }
  });
});

describe('territories', () => {
  const layers = (time: number) => sceneAt(map, time).territories[0]?.layers;

  it('hold a shape until the next keyframe', () => {
    expect(layers(year(-81))).toBeUndefined();
    expect(layers(year(-2))).toEqual([{ geometry: 'geometry/one.geojson', color: '#112233', opacity: 1 }]);
  });

  it('crossfade so that the layers always sum to one', () => {
    const middle = layers(year(1) + 5);
    expect(middle?.map((l) => l.geometry)).toEqual(['geometry/one.geojson', 'geometry/two.geojson']);
    expect(middle?.map((l) => l.color)).toEqual(['#112233', '#445566']);
    expect(middle?.map((l) => l.opacity)).toEqual([0.75, 0.25]);
  });

  it('settle on the new shape alone', () => {
    expect(layers(year(30))).toEqual([{ geometry: 'geometry/two.geojson', color: '#445566', opacity: 1 }]);
  });
});
