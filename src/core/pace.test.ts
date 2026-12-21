import { describe, expect, it } from 'vitest';
import { endOf, startOf } from './dates.ts';
import { fixtureMap, mapInput } from './fixture.ts';
import { chapterAt, playLength, secondsBetween, speedAt, step } from './pace.ts';

const year = (y: number) => startOf({ year: y });
const base = mapInput();
const timeline = base.timeline;
const span = endOf({ year: 100 }) - startOf({ year: -100 });
const first = { id: 'one', title: 'One', start: '50 BCE', text: 'First.' };
const chapters = [first, { id: 'two', title: 'Two', start: '10 CE', text: 'Second.' }];
type Points = NonNullable<typeof base.points>;
const crowd = (count: number, at = 10): Points =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, label: `P${i}`, at: [0.5, 0.5], start: String(at) }));

describe('chapterAt', () => {
  it('chapterAt is null before the first chapter and the latest one after', () => {
    const map = fixtureMap({ timeline: { ...timeline, chapters } });
    expect(chapterAt(map, year(-50) - 0.01)).toBeNull();
    expect(chapterAt(map, year(-50))?.id).toBe('one');
    expect(chapterAt(map, year(9))?.id).toBe('one');
    expect(chapterAt(map, year(10))?.id).toBe('two');
    expect(chapterAt(map, year(99))?.id).toBe('two');
  });
});

describe('speedAt', () => {
  it('speedAt is yearsPerSecond without pace', () => {
    const map = fixtureMap({ points: crowd(10) });
    expect(speedAt(map, year(10))).toBe(10);
  });

  it('speedAt slows where arrivals bunch up', () => {
    const map = fixtureMap({
      timeline: { ...timeline, yearsPerSecond: 10, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.05 } },
      points: crowd(10),
      edges: [],
    });
    expect(speedAt(map, year(10))).toBeCloseTo(0.2);
    // Far from any arrival, playback runs at full speed.
    expect(speedAt(map, year(-80))).toBe(10);
  });

  it('does not count milestones', () => {
    const points: Points = [...crowd(9), { id: 'm', label: 'M', at: [0.5, 0.5], start: '10', parent: 'p0' }];
    const map = fixtureMap({
      timeline: { ...timeline, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.05 } },
      points,
      edges: [],
    });
    expect(speedAt(map, year(10))).toBeCloseTo(2 / 9);
  });

  it('has a floor', () => {
    const map = fixtureMap({
      timeline: { ...timeline, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.5 } },
      points: crowd(1000),
      edges: [],
    });
    expect(speedAt(map, year(10))).toBe(0.5);
    const length = playLength(map);
    expect(Number.isFinite(length)).toBe(true);
    expect(length).toBeGreaterThan(span / 10);

    const empty = fixtureMap({
      timeline: { ...timeline, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.5 } },
      points: [],
      edges: [],
    });
    expect(speedAt(empty, year(10))).toBe(10);
    expect(playLength(empty)).toBeCloseTo(span / 10, 1);
  });
});

describe('step', () => {
  const map = fixtureMap({ timeline: { ...timeline, chapters } });
  const end = endOf({ year: 100 });

  it('advances by the speed', () => {
    expect(step(map, { time: year(-90), pauseLeft: 0 }, 0.5, end).time).toBeCloseTo(year(-90) + 5);
  });

  it('step stops at a chapter start and pauses', () => {
    const stopped = step(map, { time: year(10) - 1, pauseLeft: 0 }, 1, end);
    expect(stopped).toEqual({ time: year(10), pauseLeft: 3 });
    const waiting = step(map, stopped, 1, end);
    expect(waiting).toEqual({ time: year(10), pauseLeft: 2 });
    const resumed = step(map, waiting, 2.5, end);
    expect(resumed.pauseLeft).toBe(0);
    expect(resumed.time).toBeCloseTo(year(10) + 5);
  });

  it('does not pause at a chapter that starts with the timeline', () => {
    const atStart = fixtureMap({ timeline: { ...timeline, chapters: [{ ...first, start: '100 BCE' }] } });
    const moved = step(atStart, { time: year(-100), pauseLeft: 0 }, 0.5, end);
    expect(moved.pauseLeft).toBe(0);
    expect(moved.time).toBeCloseTo(year(-100) + 5);
  });

  it('never passes the end', () => {
    expect(step(map, { time: end - 1, pauseLeft: 0 }, 1, end).time).toBe(end);
  });

  it('seeking clears a pause', () => {
    const paused = step(map, { time: year(10) - 1, pauseLeft: 0 }, 1, end);
    expect(paused.pauseLeft).toBe(3);
    // The player seeks by replacing the state; playback resumes from there, not from the chapter start.
    const sought = { time: year(50), pauseLeft: 0 };
    expect(step(map, sought, 0.5, end).time).toBeCloseTo(year(50) + 5);
  });
});

describe('playLength', () => {
  it('is the span over yearsPerSecond without pace or chapters', () => {
    expect(Math.abs(playLength(fixtureMap()) - span / 10)).toBeLessThan(0.05);
  });

  it('playLength adds pauses', () => {
    const map = fixtureMap({ timeline: { ...timeline, chapters, pace: undefined } });
    expect(Math.abs(playLength(map) - (span / 10 + 6))).toBeLessThan(0.05);
  });

  it('uses pauseMs', () => {
    const pace = { arrivalsPerSecond: 1, minYearsPerSecond: 0.5, pauseMs: 1000 };
    const map = fixtureMap({ timeline: { ...timeline, chapters, pace }, points: [], edges: [] });
    expect(Math.abs(playLength(map) - (span / 10 + 2))).toBeLessThan(0.05);
  });
});

describe('secondsBetween', () => {
  it('is years over yearsPerSecond without pace', () => {
    // 50 BCE to 50 CE is 99 years, as there is no year 0.
    expect(secondsBetween(fixtureMap(), year(-50), year(50))).toBeCloseTo(9.9);
  });

  it('adds up the time spent in slow stretches, as playing does', () => {
    const map = fixtureMap({
      timeline: { ...timeline, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.05 } },
      points: [...crowd(10), ...crowd(4, 60).map((point) => ({ ...point, id: `late-${point.id}` }))],
      edges: [],
    });
    const start = startOf(map.timeline.start);
    const end = endOf(map.timeline.end);
    expect(secondsBetween(map, start, end)).toBeCloseTo(playLength(map), 1);
    // Two years at 0.2 years per second around the crowd at 10 CE.
    expect(secondsBetween(map, year(10) - 1, year(10) + 1)).toBeCloseTo(10);
    expect(secondsBetween(map, year(60), year(-40))).toBeCloseTo(-secondsBetween(map, year(-40), year(60)));
  });
});
