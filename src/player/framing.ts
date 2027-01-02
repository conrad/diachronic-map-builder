/** Where the map sits in its area: where it starts, how far it zooms and pans, and the room its places need. */
import { type DiachronicMap, type Position, toPixels } from '../core/index.ts';
import { circleRadius, PLACE_LABEL } from './PlaceCircle.tsx';

export interface Size {
  width: number;
  height: number;
}

/** Screen position of the background's top-left corner, and screen pixels per background pixel. */
export interface View {
  x: number;
  y: number;
  k: number;
}

/** Where a place is, in background pixels, and how far its circle and label reach from there, in screen pixels. */
export interface Extent {
  at: Position;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Framing {
  /** The view until the viewer zooms or pans. */
  start: View;
  min: number;
  max: number;
  /** The view moved back within the limits of panning at its zoom. */
  constrain(view: View): View;
}

/** The most zoom, and the closest a start view can be, both as multiples of the whole background's fit. */
const MAX_ZOOM = 12;
const MAX_START = 4;
/** The most of the map area that one side of a place may claim, so long labels can't shrink the map without limit. */
const MAX_ROOM = 0.25;
/** Room around each circle and label, which covers the selection ring. */
const GAP = 8;
/** Half the height of a place label's line, with its outline. */
const LABEL_HALF_LINE = 9;

/** A place's position and room along one axis. */
interface Span {
  at: number;
  before: number;
  after: number;
}

/** The lowest and highest screen pixel the places reach at zoom `k`, counted from where the background starts. */
const reach = (spans: readonly Span[], k: number): [number, number] => [
  Math.min(...spans.map(({ at, before }) => at * k - before)),
  Math.max(...spans.map(({ at, after }) => at * k + after)),
];

/** The closest zoom at which every place fits the frame. Places level on this axis set no limit. */
const closest = (spans: readonly Span[], frame: number) =>
  Math.min(
    ...spans.flatMap((a) => spans.flatMap((b) => (b.at > a.at ? [(frame - a.before - b.after) / (b.at - a.at)] : []))),
  );

/**
 * The map starts as close as it can with every extent in view. With none, it starts with the whole background fitted,
 * which is also as far out as it goes.
 */
export function frameMap(background: Size, stage: Size, extents: readonly Extent[]): Framing {
  const whole = Math.min(stage.width / background.width, stage.height / background.height);
  // An area with no size yet has no room to share out.
  const framed = whole > 0 ? extents : [];
  const across = framed.map(({ at, left, right }) => ({
    at: at[0],
    before: Math.min(left, stage.width * MAX_ROOM),
    after: Math.min(right, stage.width * MAX_ROOM),
  }));
  const down = framed.map(({ at, top, bottom }) => ({
    at: at[1],
    before: Math.min(top, stage.height * MAX_ROOM),
    after: Math.min(bottom, stage.height * MAX_ROOM),
  }));

  // What can be panned over is the background and any room a place near its edge needs beyond it.
  const axis = (offset: number, spans: readonly Span[], length: number, frame: number, k: number) => {
    const [low, high] = reach(spans, k);
    const [from, to] = [Math.min(0, low), Math.max(length * k, high)];
    return to - from <= frame ? (frame - from - to) / 2 : Math.min(0 - from, Math.max(frame - to, offset));
  };
  const constrain = ({ x, y, k }: View): View => ({
    k,
    x: axis(x, across, background.width, stage.width, k),
    y: axis(y, down, background.height, stage.height, k),
  });

  let start = { x: 0, y: 0, k: whole };
  if (framed.length) {
    const k = Math.min(whole * MAX_START, closest(across, stage.width), closest(down, stage.height));
    const centred = (spans: readonly Span[], frame: number) => {
      const [low, high] = reach(spans, k);
      return (frame - low - high) / 2;
    };
    start = { x: centred(across, stage.width), y: centred(down, stage.height), k };
  }
  return { start: constrain(start), min: Math.min(whole, start.k), max: whole * MAX_ZOOM, constrain };
}

/** The view to draw: the start for null, or the stored view within the limits. */
export function resolveView(framing: Framing, view: View | null): View {
  const { start, min } = framing;
  if (!view) return start;
  if (view.k > min) return framing.constrain(view);
  return start.k <= min ? start : framing.constrain({ ...view, k: min });
}

/** The view to store after zooming about a screen point. Null when that is the start view again. */
export function zoomView(framing: Framing, current: View, [px, py]: Position, factor: number): View | null {
  const { start, min, max } = framing;
  const k = Math.min(Math.max(current.k * factor, min), max);
  if (k <= min && start.k <= min) return null;
  const ratio = k / current.k;
  const next = framing.constrain({ k, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio });
  // Allowing only for rounding, so that slow trackpad zooming can leave the start.
  const isStart =
    Math.abs(next.k - start.k) <= start.k * 1e-9 &&
    Math.abs(next.x - start.x) <= 0.01 &&
    Math.abs(next.y - start.y) <= 0.01;
  return isStart ? null : next;
}

/** The view to store after a drag. Null when the map is as far out as it goes, so there is nothing to store. */
export function panView(framing: Framing, from: View, dx: number, dy: number): View | null {
  if (from.k <= framing.min) return null;
  return framing.constrain({ ...from, x: from.x + dx, y: from.y + dy });
}

/**
 * The room each place needs on a phone, whatever the date: for the circle of every name it can list, and its label.
 * `measure` gives a label's width in pixels. A place with no names to list never draws a circle.
 */
export function placeExtents(map: DiachronicMap, measure: (label: string) => number): Extent[] {
  return map.places.flatMap((place) => {
    const names = map.points.filter((point) => point.place === place.id && !point.parent).length;
    if (!names) return [];
    const radius = circleRadius(names);
    const side = Math.max(radius, measure(place.label) / 2) + GAP;
    const bottom = radius + PLACE_LABEL.offset + LABEL_HALF_LINE + GAP;
    return [{ at: toPixels(map.background, place.at), left: side, right: side, top: radius + GAP, bottom }];
  });
}
