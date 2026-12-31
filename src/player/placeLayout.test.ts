import { describe, expect, it } from 'vitest';
import { fixtureMap } from '../core/fixture.ts';
import { edgeGeometry, type PlaceRow, type Position, placeRows } from '../core/index.ts';
import {
  arrivalScale,
  columnCurve,
  countOf,
  layOutPlaces,
  opacitiesOf,
  type PointVisual,
  rowPositions,
  rowsUnder,
} from './placeLayout.ts';

const toScreen = ([x, y]: Position): Position => [x * 1000, y * 1000];

const point = (id: string, group?: string) => ({ id, label: id.toUpperCase(), start: '1 CE', place: 'city', group });

/** The single place's column, with every point showing. */
function column(points: ReturnType<typeof point>[], place: object = {}) {
  const map = fixtureMap({
    edges: [],
    territories: [],
    places: [{ id: 'city', label: 'City', at: [0.5, 0.5], ...place }],
    points,
  });
  const rows = placeRows(map, new Set(points.map(({ id }) => id)));
  const [result] = layOutPlaces(map.places, rows, toScreen);
  if (!result) throw new Error('No column');
  return result;
}

const three = [point('a'), point('b'), point('c')];
const groups = [
  { id: 'east', label: 'East' },
  { id: 'west', label: 'West' },
];
const grouped = [point('u'), point('e1', 'east'), point('e2', 'east'), point('w', 'west')];

const visual = (overrides: Partial<PointVisual> = {}): PointVisual => ({
  opacity: 1,
  scale: 1,
  card: 0,
  ...overrides,
});

const row = (id: string, kind: PlaceRow['kind'] = 'point', at?: Position): PlaceRow => ({
  kind,
  id,
  label: id,
  color: '#000000',
  at,
});

describe('rowPositions', () => {
  it('spaces rows, with more above a heading that is not first', () => {
    const rows = [row('a'), row('h', 'heading'), row('b')];
    expect([...rowPositions(rows, [0, 0], toScreen).values()].map(([, y]) => y)).toEqual([0, 19, 33]);
  });

  it('starts a new column at a heading with its own position', () => {
    const rows = [row('a'), row('h', 'heading', [0.8, 0.2]), row('b')];
    expect([...rowPositions(rows, [0, 0], toScreen).values()]).toEqual([
      [0, 0],
      [800, 200],
      [800, 214],
    ]);
  });
});

describe('layOutPlaces', () => {
  const positions = (place: object = {}) => [...column(three, place).positions.values()];

  it('centers the names beside the dot, on the side asked for', () => {
    expect(positions()).toEqual([
      [516, 486],
      [516, 500],
      [516, 514],
    ]);
    expect(positions({ column: { side: 'left' } }).map(([x]) => x)).toEqual([484, 484, 484]);
  });

  it('starts below the dot, or where the column says', () => {
    expect(positions({ column: { side: 'below' } })[0]).toEqual([500, 516]);
    expect(positions({ column: { at: [0.1, 0.2] } })[0]).toEqual([100, 200]);
  });

  it('leaves names in a column of their own out of the centering', () => {
    const place = { groups: [{ id: 'east', label: 'East', at: [0.9, 0.9] }] };
    const result = column([...three, point('e', 'east')], place);
    expect(result.positions.get('a')).toEqual([516, 486]);
    expect(result.positions.get('e')).toEqual([900, 914]);
  });
});

describe('columnCurve', () => {
  const middle = (side: 'left' | 'right', from: Position, to: Position) => {
    const curve = columnCurve(column(three, { column: { side } }), from, to);
    return edgeGeometry(from, to, curve, 0.5).tip[0];
  };

  it('bows out on the dot side, whichever way the edge runs', () => {
    const [top, bottom]: Position[] = [
      [100, 0],
      [100, 28],
    ] as const;
    expect(middle('right', top as Position, bottom as Position)).toBeLessThan(100);
    expect(middle('right', bottom as Position, top as Position)).toBeLessThan(100);
    expect(middle('left', top as Position, bottom as Position)).toBeGreaterThan(100);
    expect(middle('left', bottom as Position, top as Position)).toBeGreaterThan(100);
  });

  it('is straight between names at the same height', () => {
    expect(columnCurve(column(three), [100, 14], [200, 14])).toBe(0);
  });
});

describe('what a column holds', () => {
  const result = column(grouped, { groups });

  it('counts names, not headings', () => {
    expect(countOf(result)).toBe(4);
  });

  it('finds the names under a heading, or all of them for the place', () => {
    expect(rowsUnder(result, 'city')).toEqual(['u', 'e1', 'e2', 'w']);
    expect(rowsUnder(result, 'city/east')).toEqual(['e1', 'e2']);
  });

  it('shows the place and each heading as much as their most visible name', () => {
    const visuals = new Map([0.1, 0.4, 0.3, 0.8].map((opacity, i) => [grouped[i]?.id as string, visual({ opacity })]));
    expect(Object.fromEntries(opacitiesOf(result, visuals))).toEqual({ city: 0.8, 'city/east': 0.4, 'city/west': 0.8 });
  });
});

describe('arrivalScale', () => {
  const scaled = (overrides: Partial<PointVisual>) => arrivalScale(column(three), new Map([['a', visual(overrides)]]));

  it('is as large as the most grown name, or the card arriving', () => {
    expect(scaled({})).toBe(1);
    expect(scaled({ scale: 1.25 })).toBe(1.25);
    expect(scaled({ card: 1 })).toBeCloseTo(1.2);
    expect(scaled({ scale: 0.5 })).toBe(1);
  });
});
