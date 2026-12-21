import { endOf, startOf } from './dates.ts';
import type { Chapter, DiachronicMap } from './schema.ts';

/** Where playback is: an axis position, and how many seconds of a chapter pause remain. */
export interface PlaybackState {
  time: number;
  pauseLeft: number;
}

/** Playback moves in sub-steps no longer than this, so the speed can follow the arrivals. */
const SUB_STEP = 0.02;
const DEFAULT_PAUSE_MS = 3000;

interface Timing {
  /** Axis values of chapter starts, in order. */
  chapters: number[];
  /** Axis values of arrivals (points that are not milestones), sorted. */
  arrivals: number[];
}

const timings = new WeakMap<DiachronicMap, Timing>();

function timingOf(map: DiachronicMap): Timing {
  let timing = timings.get(map);
  if (!timing) {
    timing = {
      chapters: map.timeline.chapters.map((chapter) => startOf(chapter.start)),
      arrivals: map.points
        .filter((point) => !point.parent)
        .map((point) => startOf(point.start))
        .sort((a, b) => a - b),
    };
    timings.set(map, timing);
  }
  return timing;
}

/** The index of the first value that is not below `value`. */
function lowerBound(sorted: number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((sorted[mid] as number) < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The last chapter that has started by `time`, or null before the first. */
export function chapterAt(map: DiachronicMap, time: number): Chapter | null {
  const starts = timingOf(map).chapters;
  let found: Chapter | null = null;
  starts.forEach((start, i) => {
    if (start <= time) found = map.timeline.chapters[i] ?? null;
  });
  return found;
}

/** Years per second at `time`: slower where arrivals bunch up, when the map sets a pace. */
export function speedAt(map: DiachronicMap, time: number): number {
  const { yearsPerSecond, pace } = map.timeline;
  if (!pace) return yearsPerSecond;
  const { arrivals } = timingOf(map);
  const n = lowerBound(arrivals, time + 1) - lowerBound(arrivals, time - 1);
  if (n === 0) return yearsPerSecond;
  return Math.min(yearsPerSecond, Math.max(pace.minYearsPerSecond, (pace.arrivalsPerSecond * 2) / n));
}

const pauseOf = (map: DiachronicMap) => (map.timeline.pace?.pauseMs ?? DEFAULT_PAUSE_MS) / 1000;

/**
 * Moves forward by up to `seconds` of playing time, or until a chapter start is crossed. Returns the new time, the
 * seconds used, and whether it stopped at a chapter.
 */
function advance(map: DiachronicMap, time: number, seconds: number, end: number) {
  const { chapters } = timingOf(map);
  let used = 0;
  while (seconds - used > 1e-12 && time < end) {
    const dt = Math.min(SUB_STEP, seconds - used);
    const next = Math.min(end, time + speedAt(map, time) * dt);
    const crossed = chapters.find((start) => time < start && start <= next);
    if (crossed !== undefined) {
      used += (dt * (crossed - time)) / (next - time);
      return { time: crossed, used, chapter: true };
    }
    used += dt;
    time = next;
  }
  return { time, used, chapter: false };
}

/** Plays `seconds` from `state`: first the rest of any chapter pause, then forward until a chapter start or `end`. */
export function step(map: DiachronicMap, state: PlaybackState, seconds: number, end: number): PlaybackState {
  const waited = Math.min(state.pauseLeft, seconds);
  const pauseLeft = state.pauseLeft - waited;
  if (pauseLeft > 0) return { time: state.time, pauseLeft };
  const moved = advance(map, state.time, seconds - waited, end);
  // Whatever is left of this step after reaching a chapter is dropped; the pause starts fresh.
  return moved.chapter ? { time: moved.time, pauseLeft: pauseOf(map) } : { time: moved.time, pauseLeft: 0 };
}

/** Seconds that playing from the start of the timeline to its end takes, chapter pauses included. */
export function playLength(map: DiachronicMap): number {
  const end = endOf(map.timeline.end);
  let time = startOf(map.timeline.start);
  let total = 0;
  while (time < end) {
    const moved = advance(map, time, Number.POSITIVE_INFINITY, end);
    total += moved.used;
    if (moved.chapter) total += pauseOf(map);
    if (!moved.chapter) break;
    time = moved.time;
  }
  return total;
}
