import { describe, expect, it } from 'vitest';
import { fixtureMap } from './fixture.ts';
import { placeRows } from './places.ts';

const point = (id: string, start: string, extra: object = {}) => ({ id, label: id.toUpperCase(), start, ...extra });

const map = fixtureMap({
  edges: [],
  territories: [],
  places: [
    {
      id: 'city',
      label: 'City',
      at: [0.5, 0.5],
      color: '#123456',
      groups: [
        { id: 'east', label: 'East', color: '#00aa00' },
        { id: 'west', label: 'West' },
      ],
    },
    { id: 'town', label: 'Town', at: [0.2, 0.2] },
  ],
  points: [
    point('w1', '1 CE', { place: 'city', group: 'west' }),
    point('e2', '20 CE', { place: 'city', group: 'east' }),
    point('u1', '10 CE', { place: 'city' }),
    point('e1', '5 CE', { place: 'city', group: 'east' }),
    point('e3', '5 CE', { place: 'city', group: 'east', color: '#abcdef' }),
    point('t1', '1 CE', { place: 'town' }),
    point('loose', '1 CE', { at: [0.9, 0.9] }),
  ],
});
const everything = new Set(map.points.map((p) => p.id));
const ids = (visible: ReadonlySet<string>, place = 'city') =>
  placeRows(map, visible)
    .get(place)
    ?.map((row) => row.id);

describe('placeRows', () => {
  it('orders ungrouped first, then groups in declared order', () => {
    expect(ids(everything)).toEqual(['u1', 'city/east', 'e1', 'e3', 'e2', 'city/west', 'w1']);
    const rows = placeRows(map, everything).get('city') ?? [];
    expect(rows.map((row) => row.kind)).toEqual(['point', 'heading', 'point', 'point', 'point', 'heading', 'point']);
    expect(rows[1]?.label).toBe('East');
    expect(ids(everything, 'town')).toEqual(['t1']);
  });

  it('sorts points in a group by start', () => {
    // e1 and e3 share a start, so declared order decides between them.
    expect(ids(new Set(['e2', 'e3', 'e1']))).toEqual(['city/east', 'e1', 'e3', 'e2']);
  });

  it('omits groups and places with nothing visible', () => {
    expect(ids(new Set(['e1']))).toEqual(['city/east', 'e1']);
    expect(placeRows(map, new Set(['e1'])).has('town')).toBe(false);
    expect(placeRows(map, new Set(['loose'])).size).toBe(0);
  });

  it('starts a new column at the first heading showing in it', () => {
    const at: [number, number] = [0.8, 0.1];
    const columns = fixtureMap({
      edges: [],
      territories: [],
      places: [
        {
          id: 'p',
          label: 'P',
          at: [0.5, 0.5],
          groups: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B', at },
            { id: 'c', label: 'C' },
          ],
        },
      ],
      points: ['a', 'b', 'c'].map((group) => point(`in-${group}`, '1 CE', { place: 'p', group })),
    });
    const starts = (...visible: string[]) =>
      (placeRows(columns, new Set(visible)).get('p') ?? [])
        .filter((row) => row.kind === 'heading')
        .map((row) => [row.id, row.at]);
    expect(starts('in-a', 'in-b', 'in-c')).toEqual([
      ['p/a', undefined],
      ['p/b', at],
      ['p/c', undefined],
    ]);
    // C is in B's column even before B has a name, so it doesn't jump there later.
    expect(starts('in-a', 'in-c')).toEqual([
      ['p/a', undefined],
      ['p/c', at],
    ]);
  });

  it('says which names are events', () => {
    const events = fixtureMap({
      edges: [],
      places: [{ id: 'p', label: 'P', at: [0.5, 0.5], groups: [{ id: 'g', label: 'G' }] }],
      points: [
        point('show', '1 CE', { place: 'p', marker: 'star' }),
        point('band', '2 CE', { place: 'p', group: 'g' }),
      ],
    });
    expect(
      placeRows(events, new Set(['show', 'band']))
        .get('p')
        ?.map((row) => [row.id, row.marker]),
    ).toEqual([
      ['show', 'star'],
      ['p/g', undefined],
      ['band', 'dot'],
    ]);
  });

  it('never lists milestones', () => {
    const withMilestone = fixtureMap({
      edges: [],
      places: [{ id: 'p', label: 'P', at: [0.5, 0.5] }],
      points: [point('x', '1 CE', { place: 'p' }), point('x-home', '2 CE', { place: 'p', parent: 'x' })],
    });
    expect(
      placeRows(withMilestone, new Set(['x', 'x-home']))
        .get('p')
        ?.map((row) => row.id),
    ).toEqual(['x']);
    expect(placeRows(withMilestone, new Set(['x-home'])).has('p')).toBe(false);
  });

  it('colors a heading by its group, then by the place', () => {
    const rows = placeRows(map, everything).get('city') ?? [];
    const color = (id: string) => rows.find((row) => row.id === id)?.color;
    expect(color('city/east')).toBe('#00aa00');
    expect(color('city/west')).toBe('#123456');
    expect(color('e3')).toBe('#abcdef');
    const plain = fixtureMap({
      edges: [],
      places: [{ id: 'p', label: 'P', at: [0.5, 0.5], groups: [{ id: 'g', label: 'G' }] }],
      points: [point('x', '1 CE', { place: 'p', group: 'g' })],
    });
    expect(placeRows(plain, new Set(['x'])).get('p')?.[0]?.color).toBe('#7a1f1f');
  });
});
