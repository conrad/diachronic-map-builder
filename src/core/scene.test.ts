import { describe, expect, it } from 'vitest';
import { endOf, startOf } from './dates.ts';
import { fixtureMap } from './fixture.ts';
import { step } from './pace.ts';
import { pointPresets } from './presets.ts';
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

describe('arrival cards', () => {
  const cardMap = (speedTarget = { preset: 'card' as const, ms: 1000, easing: 'linear' as const }) =>
    fixtureMap({
      points: [
        { id: 'a', label: 'A', at: [0.25, 0.5], start: '50 BCE' },
        { id: 'b', label: 'B', at: [0.75, 0.5], start: '50 BCE', enter: speedTarget },
      ],
      edges: [{ id: 'a-b', from: 'a', to: 'b', start: '50 BCE', visibility: 'focus' }],
    });
  const edgesAt = (m: ReturnType<typeof cardMap>, time: number, speed: number) => sceneAt(m, time, speed).edges;

  it('a focus edge is absent when paused', () => {
    expect(edgesAt(cardMap(), year(-50) + 0.2, 0)).toEqual([]);
    expect(edgesAt(cardMap(), year(-50) + 0.2, 10)).toHaveLength(1);
  });

  it('a focus edge draws in while its target arrives during play, and leaves when the arrival ends', () => {
    const m = cardMap();
    // 1000 ms at 1 year per second lasts 1 year.
    const early = edgesAt(m, year(-50) + 0.2, 1)[0];
    expect(early?.visual.drawn).toBeCloseTo(0.5);
    expect(early?.visual.opacity).toBe(1);
    expect(edgesAt(m, year(-50) + 0.9, 1)[0]?.visual.opacity).toBeCloseTo(0.5);
    expect(edgesAt(m, year(-50) + 1.1, 1)).toEqual([]);
  });

  it('a focus edge is absent when the target has no length', () => {
    expect(edgesAt(cardMap({ preset: 'card', ms: 0, easing: 'linear' }), year(-50), 10)).toEqual([]);
  });

  it('the card preset rises, holds and shrinks', () => {
    const at = (p: number) => pointPresets.card(p).card;
    expect(at(0.04)).toBeCloseTo(0.5);
    expect(at(0.5)).toBe(1);
    expect(at(0.9)).toBeCloseTo(0.5);
  });

  it('existing presets report card 0', () => {
    for (const name of ['none', 'fade', 'pop'] as const) expect(pointPresets[name](0.5).card).toBe(0);
  });

  it('defaults the card preset to 3500 ms, unless ms or years is given', () => {
    const enter = (value: object) =>
      fixtureMap({ points: [{ id: 'a', label: 'A', at: [0, 0], start: '1 CE', enter: value }] } as never).points[0]
        ?.enter;
    expect(enter({ preset: 'card' })).toMatchObject({ ms: 3500 });
    expect(enter({ preset: 'card', ms: 800 })).toMatchObject({ ms: 800 });
    expect(enter({ preset: 'card', years: 2 })).toMatchObject({ years: 2 });
    expect(enter({ preset: 'pop' })).toMatchObject({ ms: 500 });
  });
});

describe('dimming', () => {
  const dimMap = fixtureMap({
    points: [
      { id: 'a', label: 'A', at: [0.25, 0.5], start: '50 BCE', dim: { from: '30 BCE', reason: 'Quiet' } },
      { id: 'b', label: 'B', at: [0.75, 0.5], start: '50 BCE' },
    ],
    edges: [],
  });
  const dimmedAt = (time: number) => sceneAt(dimMap, time).points.map(({ dimmed }) => dimmed);

  it('dims from the start of dim.from', () => {
    expect(dimmedAt(year(-30) - 0.01)).toEqual([false, false]);
    expect(dimmedAt(year(-30))).toEqual([true, false]);
    expect(dimmedAt(year(-10))).toEqual([true, false]);
  });

  it('is ignored on milestones', () => {
    const milestone = fixtureMap({
      points: [
        { id: 'a', label: 'A', at: [0.25, 0.5], start: '50 BCE' },
        {
          id: 'm',
          label: 'M',
          at: [0.75, 0.5],
          start: '50 BCE',
          parent: 'a',
          dim: { from: '30 BCE', reason: 'Quiet' },
        },
      ],
      edges: [],
    });
    expect(sceneAt(milestone, year(-10)).points.map(({ dimmed }) => dimmed)).toEqual([false, false]);
  });
});

describe('real-time animations with pace', () => {
  // Cards arrive in a quiet stretch and in a busy one, so the speed changes while they are on screen.
  const pacedMap = (yearsPerSecond: number, minYearsPerSecond: number) =>
    fixtureMap({
      timeline: { start: '1970', end: '2030', yearsPerSecond, pace: { arrivalsPerSecond: 0.5, minYearsPerSecond } },
      points: [
        ...['1975', '1980', '1984', '1989', '1991', '1997'].map((start) => ({
          id: `card-${start}`,
          label: start,
          at: [0.5, 0.5] as [number, number],
          start,
          enter: { preset: 'card' as const },
        })),
        ...['1980', '1981', '1981', '1982', '1983', '1983', '1985', '1990', '1990', '1991'].map((start, i) => ({
          id: `busy-${i}`,
          label: start,
          at: [0.5, 0.5] as [number, number],
          start,
        })),
      ],
      edges: [],
      territories: [],
    });

  for (const [yearsPerSecond, min] of [
    [2, 0.5],
    [6, 1],
  ] as const) {
    it(`never bring a finished card back, and last the same playing time (${yearsPerSecond}/s, min ${min})`, () => {
      const map = pacedMap(yearsPerSecond, min);
      const end = endOf(map.timeline.end);
      const frame = 1 / 60;
      const shown = new Map<string, number>();
      const finished = new Set<string>();
      let state = { time: startOf(map.timeline.start), pauseLeft: 0 };
      while (state.time < end) {
        const scene = sceneAt(map, state.time, yearsPerSecond);
        for (const { point, visual } of scene.points) {
          if (!point.id.startsWith('card-')) continue;
          if (visual.card > 0) {
            expect(finished.has(point.id), `${point.id} came back at ${state.time}`).toBe(false);
            shown.set(point.id, (shown.get(point.id) ?? 0) + frame);
          } else if (shown.has(point.id)) finished.add(point.id);
        }
        state = step(map, state, frame, end);
      }
      expect([...shown.keys()]).toHaveLength(6);
      for (const [id, seconds] of shown) expect(seconds, id).toBeCloseTo(3.5, 1);
    });
  }
});
