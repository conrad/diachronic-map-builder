/** Where the names in each place's column go, and what a column holds. */
import type { Place, PlaceRow, Position, Scene } from '../core/index.ts';

const ROW_HEIGHT = 14;
const HEADING_GAP = 5;
/** From the place dot to the names, when the column has no position of its own. */
const DOT_GAP = 16;
/** From the inner end of a row, where its leader line stops, to its text. */
const NAME_GAP = 5;
/** How far an edge between two names of one column bows out: a base, and a share of the distance between them. */
const ARC_DEPTH = 10;
const ARC_GROWTH = 0.45;

export type PointVisual = Scene['points'][number]['visual'];
export type Side = Place['column']['side'];

/**
 * Screen position of each row's inner end, where its leader line and edges stop. The first row's is `anchor`, and
 * the rest follow downwards, with extra space above each heading after the first row. A heading with its own position
 * starts a new column there.
 */
export function rowPositions(
  rows: readonly PlaceRow[],
  anchor: Position,
  toScreen: (position: Position) => Position,
  rowHeight = ROW_HEIGHT,
  headingGap = HEADING_GAP,
): Map<string, Position> {
  const result = new Map<string, Position>();
  let [x, y] = anchor;
  rows.forEach((row, i) => {
    if (row.kind === 'heading' && row.at) [x, y] = toScreen(row.at);
    else if (i > 0) y += rowHeight + (row.kind === 'heading' ? headingGap : 0);
    result.set(row.id, [x, y]);
  });
  return result;
}

export interface Column {
  place: Place;
  dot: Position;
  side: Side;
  rows: PlaceRow[];
  positions: Map<string, Position>;
}

export function layOutPlaces(
  places: readonly Place[],
  rowsByPlace: Map<string, PlaceRow[]>,
  toScreen: (position: Position) => Position,
): Column[] {
  return places.flatMap((place) => {
    const rows = rowsByPlace.get(place.id);
    if (!rows) return [];
    const dot = toScreen(place.at);
    const { side } = place.column;
    let anchor: Position;
    if (place.column.at) anchor = toScreen(place.column.at);
    else if (side === 'below') anchor = [dot[0], dot[1] + DOT_GAP];
    else {
      // Only the names beside the dot are centered on it, not those in columns of their own.
      const elsewhere = rows.findIndex((row) => row.kind === 'heading' && row.at);
      const beside = elsewhere < 0 ? rows : rows.slice(0, elsewhere);
      const height = [...rowPositions(beside, [0, 0], toScreen).values()].at(-1)?.[1] ?? 0;
      anchor = [dot[0] + (side === 'right' ? DOT_GAP : -DOT_GAP), dot[1] - height / 2];
    }
    return { place, dot, side, rows, positions: rowPositions(rows, anchor, toScreen) };
  });
}

/**
 * The curve for an edge between two names in one column. Their inner ends line up, so a straight line would run along
 * the column's edge. This bows it out on the dot side, away from the names, further the more rows apart they are, so
 * that several edges from one name stay apart.
 */
export function columnCurve(column: Column, from: Position, to: Position): number {
  const dy = to[1] - from[1];
  if (dy === 0) return 0;
  const depth = ARC_DEPTH + Math.abs(dy) * ARC_GROWTH;
  // A quadratic curve reaches halfway to its control point, which edgeGeometry puts dy * curve to the side.
  const outward = column.side === 'left' ? 1 : -1;
  return (outward * 2 * depth) / dy;
}

/** Where a row's text goes relative to its inner end, and how it is aligned. */
export function textPlacement(side: Side) {
  if (side === 'right') return { x: NAME_GAP, y: 0, textAnchor: 'start' as const };
  if (side === 'left') return { x: -NAME_GAP, y: 0, textAnchor: 'end' as const };
  return { x: 0, y: ROW_HEIGHT / 2, textAnchor: 'middle' as const };
}

/** How many names a place lists. */
export const countOf = (column: Column) => column.rows.filter((row) => row.kind === 'point').length;

/**
 * How large a place's circle is drawn: as large as its most grown name, so an arrival pops the circle the way it
 * would pop the name. A name arriving with a card swells the circle while its card would show.
 */
export function arrivalScale(column: Column, visuals: Map<string, PointVisual>): number {
  let scale = 1;
  for (const row of column.rows) {
    const visual = visuals.get(row.id);
    if (row.kind === 'point' && visual) scale = Math.max(scale, visual.scale, 1 + 0.2 * visual.card);
  }
  return scale;
}

/** Ids of the names under a heading, or of every name in the column when given the place id. */
export function rowsUnder(column: Column, id: string): string[] {
  const result: string[] = [];
  let heading: string | null = null;
  for (const row of column.rows) {
    if (row.kind === 'heading') heading = row.id;
    else if (id === column.place.id || id === heading) result.push(row.id);
  }
  return result;
}

/**
 * How present a place's dot and each of its headings are: as much as the most present name they belong to, so a
 * new place or group never shows before its first name does. Keyed by place id and heading id.
 */
export function opacitiesOf(column: Column, visuals: Map<string, PointVisual>): Map<string, number> {
  const result = new Map<string, number>();
  let heading: string | null = null;
  let all = 0;
  for (const row of column.rows) {
    if (row.kind === 'heading') {
      heading = row.id;
      result.set(row.id, 0);
      continue;
    }
    const opacity = visuals.get(row.id)?.opacity ?? 0;
    all = Math.max(all, opacity);
    // Ungrouped names come first, before any heading.
    if (heading) result.set(heading, Math.max(result.get(heading) ?? 0, opacity));
  }
  result.set(column.place.id, all);
  return result;
}
