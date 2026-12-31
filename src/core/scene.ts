import { endOf, type HistoricalDate, startOf } from './dates.ts';
import { secondsBetween } from './pace.ts';
import { type EdgeVisual, easings, edgePresets, type PointVisual, pointPresets } from './presets.ts';
import type { DiachronicMap, MapEdge, MapPoint, Territory } from './schema.ts';

/** Everything visible at one instant. The player draws this and decides nothing about timing itself. */
export interface Scene {
  territories: { territory: Territory; opacity: number; layers: TerritoryLayer[] }[];
  edges: { edge: MapEdge; visual: EdgeVisual }[];
  /** `cleared` points have left the map under `clearAfter`. They stay in the scene so that a selection can bring them back. */
  points: { point: MapPoint; visual: PointVisual; dimmed: boolean; cleared: boolean }[];
}

export interface TerritoryLayer {
  geometry: string;
  color: string;
  /** Layers of one territory always sum to at most 1, so add them rather than stacking them. */
  opacity: number;
}

interface Timing {
  ms?: number;
  years?: number;
  easing: keyof typeof easings;
}

/** Length in timeline years. Real-time (ms) animations have no length unless the map is playing. */
function lengthInYears(timing: Timing, playbackSpeed: number): number {
  return timing.years ?? ((timing.ms ?? 0) / 1000) * playbackSpeed;
}

/**
 * How far an animation that starts at `start` has got by `time`, before capping at 1. A map with a `pace` changes
 * speed while it plays, so its real-time animations count the playing seconds since they began instead: a card that
 * started in a slow stretch keeps its length when the speed picks up, and never comes back. `playbackSpeed` is the
 * map's top speed there, so `yearsPerSecond` plays the map as written. Null when the animation has no length.
 */
function elapsed(
  map: DiachronicMap,
  timing: Timing,
  start: number,
  time: number,
  playbackSpeed: number,
): number | null {
  if (timing.years === undefined && map.timeline.pace && playbackSpeed > 0) {
    const ms = timing.ms ?? 0;
    if (ms <= 0) return null;
    const seconds = (secondsBetween(map, start, time) * map.timeline.yearsPerSecond) / playbackSpeed;
    return seconds / (ms / 1000);
  }
  const length = lengthInYears(timing, playbackSpeed);
  return length > 0 ? (time - start) / length : null;
}

/** How far an animation has got, from 0 to 1. One with no length is done as soon as it starts. */
function progressOf(map: DiachronicMap, timing: Timing, start: number, time: number, playbackSpeed: number): number {
  if (time < start) return 0;
  return Math.min(1, elapsed(map, timing, start, time, playbackSpeed) ?? 1);
}

type Animation = Timing & { preset: string };

/** Which animation applies and how present the item is, or null when it is not on the map. */
function presence<E extends Animation, X extends Animation>(
  map: DiachronicMap,
  item: { start: HistoricalDate; end?: HistoricalDate; enter: E; exit: X },
  time: number,
  playbackSpeed: number,
): { preset: E['preset'] | X['preset']; amount: number } | null {
  const start = startOf(item.start);
  if (time < start) return null;
  const entered = progressOf(map, item.enter, start, time, playbackSpeed);
  const end = item.end ? endOf(item.end) : Number.POSITIVE_INFINITY;
  if (time < end) return { preset: item.enter.preset, amount: easings[item.enter.easing](entered) };
  const { exit } = item;
  const left = exit.preset === 'none' ? 1 : progressOf(map, exit, end, time, playbackSpeed);
  if (left === 1) return null;
  return { preset: exit.preset, amount: Math.min(easings[item.enter.easing](entered), 1 - easings[exit.easing](left)) };
}

function territoryAt(
  map: DiachronicMap,
  territory: Territory,
  time: number,
  playbackSpeed: number,
): Scene['territories'][number] | null {
  const { keyframes } = territory;
  const index = keyframes.findLastIndex((keyframe) => time >= startOf(keyframe.date));
  const current = keyframes[index];
  const first = keyframes[0];
  if (!current || !first) return null;

  const life = presence(
    map,
    { start: first.date, end: territory.end, enter: { preset: 'none', ms: 0, easing: 'linear' }, exit: territory.exit },
    time,
    playbackSpeed,
  );
  if (!life) return null;

  const { transition } = current;
  const arrived =
    transition.preset === 'step'
      ? 1
      : easings[transition.easing](progressOf(map, transition, startOf(current.date), time, playbackSpeed));
  const layer = (i: number, opacity: number): TerritoryLayer => ({
    geometry: (keyframes[i] as Territory['keyframes'][number]).geometry,
    color: keyframes.slice(0, i + 1).findLast((k) => k.color)?.color ?? territory.color,
    opacity,
  });
  const layers = [layer(index, arrived)];
  if (arrived < 1 && index > 0) layers.unshift(layer(index - 1, 1 - arrived));
  return { territory, opacity: territory.opacity * life.amount, layers };
}

/** A focus edge's look while its `to` point is arriving during play, or null when it should not be drawn. */
function arrivalLine(map: DiachronicMap, edge: MapEdge, time: number, playbackSpeed: number): EdgeVisual | null {
  const target = map.points.find((point) => point.id === edge.to);
  if (!target || playbackSpeed <= 0) return null;
  const start = startOf(target.start);
  const p = elapsed(map, target.enter, start, time, playbackSpeed);
  if (p === null || time < start || p >= 1) return null;
  return { drawn: Math.min(1, p / 0.4), opacity: p < 0.8 ? 1 : (1 - p) / 0.2 };
}

/** When each point with news by `time` last had some: its own start, or its latest milestone so far. */
function latestNews(map: DiachronicMap, time: number): Map<string, number> {
  const latest = new Map<string, number>();
  for (const point of map.points) {
    const id = point.parent ?? point.id;
    const start = startOf(point.start);
    if (start <= time) latest.set(id, Math.max(start, latest.get(id) ?? start));
  }
  return latest;
}

/**
 * The scene at an axis position (see dates.ts). Pure: the same arguments always give the same scene.
 *
 * `playbackSpeed` is years per second while playing and 0 otherwise. It is what gives real-time
 * animations a place on the timeline, so a paused or scrubbed map always shows settled states. With a `pace`, pass
 * the map's `yearsPerSecond`: real-time animations then last their length in playing seconds, however the speed
 * changes while they run.
 */
export function sceneAt(map: DiachronicMap, time: number, playbackSpeed = 0): Scene {
  const { clearAfter } = map;
  const news = clearAfter === undefined ? null : latestNews(map, time);
  return {
    territories: map.territories.flatMap((territory) => territoryAt(map, territory, time, playbackSpeed) ?? []),
    edges: map.edges.flatMap((edge) => {
      const life = presence(map, edge, time, playbackSpeed);
      if (!life) return [];
      if (edge.visibility === 'always') return { edge, visual: edgePresets[life.preset](life.amount) };
      const visual = arrivalLine(map, edge, time, playbackSpeed);
      return visual ? { edge, visual } : [];
    }),
    points: map.points.flatMap((point) => {
      const life = presence(map, point, time, playbackSpeed);
      if (!life) return [];
      // Milestones never dim: they mark a moment, not something that can go quiet.
      const dimmed = point.parent === undefined && point.dim !== undefined && time >= startOf(point.dim.from);
      const visual = pointPresets[life.preset](life.amount);
      // Milestones follow the point they belong to, so they are never cleared themselves.
      const latest = point.parent === undefined ? news?.get(point.id) : undefined;
      if (clearAfter === undefined || latest === undefined || time < latest + clearAfter)
        return { point, visual, dimmed, cleared: false };
      const { exit } = point;
      const left = exit.preset === 'none' ? 1 : progressOf(map, exit, latest + clearAfter, time, playbackSpeed);
      if (left === 1) return { point, visual, dimmed, cleared: true };
      return { point, visual: pointPresets[exit.preset](1 - easings[exit.easing](left)), dimmed, cleared: false };
    }),
  };
}

/**
 * Everything on a map with `clearAfter` at once, whatever its date: the settled last moment, with nothing cleared.
 * A point that ends before the timeline does is not in it.
 */
export function sceneOfAll(map: DiachronicMap): Scene {
  // The very end belongs to the following year, so stop just short of it.
  return sceneAt({ ...map, clearAfter: undefined }, endOf(map.timeline.end) - 1e-6);
}

/**
 * What to draw of a scene, given the ids a selection brings forward. Milestones show only while their point is
 * selected. Cleared points show only while they are part of the selection, and so do the edges that touch them.
 */
export function drawnScene(scene: Scene, related: ReadonlySet<string> = new Set()): Scene {
  const hidden = new Set(
    scene.points.filter(({ point, cleared }) => cleared && !related.has(point.id)).map(({ point }) => point.id),
  );
  return {
    ...scene,
    points: scene.points.filter(({ point }) => !hidden.has(point.id) && (!point.parent || related.has(point.id))),
    // An arriving point's line may come from one that has been cleared, and then starts at its place.
    edges: scene.edges.filter(
      ({ edge }) => edge.visibility === 'focus' || !(hidden.has(edge.from) || hidden.has(edge.to)),
    ),
  };
}
