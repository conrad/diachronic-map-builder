import { endOf, type HistoricalDate, startOf } from './dates.ts';
import { type EdgeVisual, easings, edgePresets, type PointVisual, pointPresets } from './presets.ts';
import type { DiachronicMap, MapEdge, MapPoint, Territory } from './schema.ts';

/** Everything visible at one instant. The player draws this and decides nothing about timing itself. */
export interface Scene {
  territories: { territory: Territory; opacity: number; layers: TerritoryLayer[] }[];
  edges: { edge: MapEdge; visual: EdgeVisual }[];
  points: { point: MapPoint; visual: PointVisual; dimmed: boolean }[];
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

function progress(time: number, start: number, length: number): number {
  if (time < start) return 0;
  return length > 0 ? Math.min(1, (time - start) / length) : 1;
}

type Animation = Timing & { preset: string };

/** Which animation applies and how present the item is, or null when it is not on the map. */
function presence<E extends Animation, X extends Animation>(
  item: { start: HistoricalDate; end?: HistoricalDate; enter: E; exit: X },
  time: number,
  playbackSpeed: number,
): { preset: E['preset'] | X['preset']; amount: number } | null {
  const start = startOf(item.start);
  if (time < start) return null;
  const entered = progress(time, start, lengthInYears(item.enter, playbackSpeed));
  const end = item.end ? endOf(item.end) : Number.POSITIVE_INFINITY;
  if (time < end) return { preset: item.enter.preset, amount: easings[item.enter.easing](entered) };
  const { exit } = item;
  const left = exit.preset === 'none' ? 1 : progress(time, end, lengthInYears(exit, playbackSpeed));
  if (left === 1) return null;
  return { preset: exit.preset, amount: Math.min(easings[item.enter.easing](entered), 1 - easings[exit.easing](left)) };
}

function territoryAt(territory: Territory, time: number, playbackSpeed: number): Scene['territories'][number] | null {
  const { keyframes } = territory;
  const index = keyframes.findLastIndex((keyframe) => time >= startOf(keyframe.date));
  const current = keyframes[index];
  const first = keyframes[0];
  if (!current || !first) return null;

  const life = presence(
    { start: first.date, end: territory.end, enter: { preset: 'none', ms: 0, easing: 'linear' }, exit: territory.exit },
    time,
    playbackSpeed,
  );
  if (!life) return null;

  const { transition } = current;
  const arrived =
    transition.preset === 'step'
      ? 1
      : easings[transition.easing](progress(time, startOf(current.date), lengthInYears(transition, playbackSpeed)));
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
  const length = lengthInYears(target.enter, playbackSpeed);
  const start = startOf(target.start);
  if (length <= 0 || time < start || time >= start + length) return null;
  const p = (time - start) / length;
  return { drawn: Math.min(1, p / 0.4), opacity: p < 0.8 ? 1 : (1 - p) / 0.2 };
}

/**
 * The scene at an axis position (see dates.ts). Pure: the same arguments always give the same scene.
 *
 * `playbackSpeed` is years per second while playing and 0 otherwise. It is what gives real-time
 * animations a place on the timeline, so a paused or scrubbed map always shows settled states.
 */
export function sceneAt(map: DiachronicMap, time: number, playbackSpeed = 0): Scene {
  return {
    territories: map.territories.flatMap((territory) => territoryAt(territory, time, playbackSpeed) ?? []),
    edges: map.edges.flatMap((edge) => {
      const life = presence(edge, time, playbackSpeed);
      if (!life) return [];
      if (edge.visibility === 'always') return { edge, visual: edgePresets[life.preset](life.amount) };
      const visual = arrivalLine(map, edge, time, playbackSpeed);
      return visual ? { edge, visual } : [];
    }),
    points: map.points.flatMap((point) => {
      const life = presence(point, time, playbackSpeed);
      if (!life) return [];
      const dimmed = point.dim !== undefined && time >= startOf(point.dim.from);
      return { point, visual: pointPresets[life.preset](life.amount), dimmed };
    }),
  };
}
