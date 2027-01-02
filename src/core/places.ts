import { startOf } from './dates.ts';
import { DEFAULT_COLOR, type DiachronicMap, type MapPoint, type Position } from './schema.ts';

/** One line in a place's column: a group heading or a point's name. */
export interface PlaceRow {
  kind: 'heading' | 'point';
  /** The point id, or `<place id>/<group id>` for a heading, so it never clashes with a point. */
  id: string;
  label: string;
  color: string;
  /** On a point: "star" marks an event. */
  marker?: MapPoint['marker'];
  /** On a heading: starts a new column at this map position. */
  at?: Position;
}

/**
 * The rows of each place's column, keyed by place id. Ungrouped points come first, then each group in declared
 * order under its heading. Points are in order of arrival, then declared order. Places with nothing visible are
 * left out, and so are groups. Milestones are never listed.
 */
export function placeRows(map: DiachronicMap, visible: ReadonlySet<string>): Map<string, PlaceRow[]> {
  const order = new Map(map.points.map((point, i) => [point.id, i]));
  const byArrival = (a: MapPoint, b: MapPoint) =>
    startOf(a.start) - startOf(b.start) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  const row = ({ id, label, color, marker }: MapPoint): PlaceRow => ({ kind: 'point', id, label, color, marker });

  const result = new Map<string, PlaceRow[]>();
  for (const place of map.places) {
    const here = map.points
      .filter((point) => point.place === place.id && !point.parent && visible.has(point.id))
      .sort(byArrival);
    if (!here.length) continue;
    const declared = new Set(place.groups.map((group) => group.id));
    const rows = here.filter((point) => !point.group || !declared.has(point.group)).map(row);
    // Where the next column starts, until a heading takes it. A group with no names showing still starts its column, so
    // the groups after it don't move when its first name arrives.
    let at: Position | undefined;
    for (const group of place.groups) {
      at = group.at ?? at;
      const members = here.filter((point) => point.group === group.id);
      if (!members.length) continue;
      const color = group.color ?? place.color ?? DEFAULT_COLOR;
      rows.push({ kind: 'heading', id: `${place.id}/${group.id}`, label: group.label, color, at }, ...members.map(row));
      at = undefined;
    }
    result.set(place.id, rows);
  }
  return result;
}
