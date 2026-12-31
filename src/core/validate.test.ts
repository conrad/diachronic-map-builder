import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fixtureMap, mapInput } from './fixture.ts';
import { mapJsonSchema } from './schema.ts';
import { checkMap, type MapFiles, parseMap } from './validate.ts';

const polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
  ],
};
const files: MapFiles = {
  exists: () => true,
  readJson: () => ({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: polygon }] }),
  imageSize: () => ({ width: 400, height: 200 }),
};
const base = mapInput();
const [pointA, pointB] = base.points as [NonNullable<typeof base.points>[0], NonNullable<typeof base.points>[0]];
const edge = (base.edges as NonNullable<typeof base.edges>)[0] as NonNullable<typeof base.edges>[0];
const territory = (base.territories as NonNullable<typeof base.territories>)[0] as NonNullable<
  typeof base.territories
>[0];

const check = (overrides: Parameters<typeof fixtureMap>[0], io = files) =>
  checkMap(fixtureMap(overrides), io).map(({ severity, path }) => `${severity} ${path}`);

describe('parseMap', () => {
  const problems = (overrides: object) =>
    parseMap({ ...base, ...overrides }).issues.map((i) => `${i.path}: ${i.message}`);

  it('accepts the fixture', () => {
    expect(problems({})).toEqual([]);
  });

  it('points at the field and says what is wrong', () => {
    expect(problems({ points: [pointA, { ...pointB, start: 'soonish' }] })).toEqual([
      expect.stringMatching(/^points\[1\]\.start: .*"soonish" is not a recognised date/),
    ]);
    expect(problems({ points: [{ ...pointA, start: { year: 0 } }] })).toEqual([
      expect.stringMatching(/^points\[0\]\.start: .*no year 0/),
    ]);
    expect(problems({ points: [{ ...pointA, colour: '#ffffff' }] })).toEqual([
      expect.stringMatching(/^points\[0\]: .*colour/),
    ]);
    expect(problems({ edges: [{ ...edge, enter: { preset: 'draw', ms: 1, years: 1 } }] })).toEqual([
      expect.stringMatching(/^edges\[0\]\.enter: set either ms or years/),
    ]);
  });

  it('refuses a pace so slow that playback would never end', () => {
    const timeline = { ...base.timeline, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.001 } };
    expect(problems({ timeline })).toEqual([
      expect.stringMatching(/^timeline\.pace\.minYearsPerSecond: .*at least 0\.01/),
    ]);
    expect(problems({ timeline: { ...timeline, pace: { arrivalsPerSecond: 1, minYearsPerSecond: 0.01 } } })).toEqual(
      [],
    );
  });

  it('fills a missing position from the place', () => {
    const { map } = parseMap({
      ...base,
      places: [city],
      points: [pointA, { ...pointB, at: undefined, place: 'city' }],
    });
    expect(map?.points[1]?.at).toEqual([0.5, 0.4]);
  });

  it('finds an unknown place', () => {
    expect(problems({ places: [city], points: [pointA, { ...pointB, at: undefined, place: 'nowhere' }] })).toEqual([
      expect.stringMatching(/^points\[1\]\.place: There is no place with id "nowhere"/),
    ]);
  });

  it('finds a point with neither a position nor a place', () => {
    expect(problems({ points: [pointA, { ...pointB, at: undefined }] })).toEqual([
      expect.stringMatching(/^points\[1\]\.at: /),
    ]);
  });
});

const city = { id: 'city', label: 'City', at: [0.5, 0.4] as [number, number], groups: [{ id: 'east', label: 'East' }] };

describe('checkMap', () => {
  it('accepts the fixture', () => {
    expect(check({})).toEqual([]);
  });

  it('finds broken references and duplicate ids', () => {
    expect(check({ edges: [{ ...edge, to: 'nowhere' }] })).toEqual(['error edges[0].to']);
    expect(check({ edges: [{ ...edge, id: 'a' }] })).toEqual(['error edges[0].id']);
  });

  it('finds groups the place does not declare, and groups without a place', () => {
    const places = [city];
    expect(check({ places, points: [pointA, { ...pointB, place: 'city', group: 'east' }] })).toEqual([]);
    expect(check({ places, points: [pointA, { ...pointB, place: 'city', group: 'west' }] })).toEqual([
      'error points[1].group',
    ]);
    expect(check({ places, points: [pointA, { ...pointB, group: 'east' }] })).toEqual(['error points[1].group']);
  });

  it('finds place ids that clash with other ids', () => {
    expect(check({ places: [{ ...city, id: 'a' }] })).toEqual(['error places[0].id']);
    expect(
      check({
        places: [{ ...city, groups: [...city.groups, { id: 'east', label: 'Again' }] }],
      }),
    ).toEqual(['error places[0].groups[1].id']);
  });

  it('finds chapters out of date order or outside the timeline', () => {
    const one = { id: 'one', title: 'One', start: '50 BCE', text: 'First.' };
    const two = { id: 'two', title: 'Two', start: '10 CE', text: 'Second.' };
    const timeline = base.timeline;
    expect(check({ timeline: { ...timeline, chapters: [one, two] } })).toEqual([]);
    expect(check({ timeline: { ...timeline, chapters: [two, one] } })).toEqual(['error timeline.chapters[1].start']);
    expect(check({ timeline: { ...timeline, chapters: [one, { ...two, start: '200 CE' }] } })).toEqual([
      'warning timeline.chapters[1].start',
    ]);
    expect(check({ timeline: { ...timeline, chapters: [one, { ...two, id: 'a' }] } })).toEqual([
      'error timeline.chapters[1].id',
    ]);
  });

  it('checks a chapter against the timeline even when it is out of order', () => {
    const later = { id: 'later', title: 'Later', start: '50 BCE', text: 'First.' };
    const early = { id: 'early', title: 'Early', start: '200 BCE', text: 'Second.' };
    expect(check({ timeline: { ...base.timeline, chapters: [later, early] } })).toEqual([
      'error timeline.chapters[1].start',
      'warning timeline.chapters[1].start',
    ]);
  });

  it('warns about card lines that no arrival card shows', () => {
    const card = ['First release'];
    const enter = { preset: 'card' as const };
    const withA = (extra: object) => check({ points: [{ ...pointA, ...extra }, pointB], edges: [] });
    expect(withA({ card })).toEqual(['warning points[0].card']);
    expect(withA({ card, enter })).toEqual([]);
    expect(withA({ card: [] })).toEqual([]);
  });

  it('warns about a card exit, which would show the arrival card again', () => {
    const exit = { preset: 'card' as const };
    const withA = (extra: object) => check({ points: [{ ...pointA, ...extra }, pointB], edges: [] });
    expect(withA({ exit })).toEqual(['warning points[0].exit.preset']);
    expect(withA({ exit, card: ['First release'] })).toEqual(['warning points[0].exit.preset']);
  });

  it('finds places off the map', () => {
    expect(check({ places: [{ ...city, at: [2, 0.5] }] })).toEqual(['error places[0].at']);
    expect(check({ places: [{ ...city, column: { at: [0.5, -1] } }] })).toEqual(['error places[0].column.at']);
    expect(check({ places: [{ ...city, groups: [{ id: 'east', label: 'East', at: [0.5, -1] }] }] })).toEqual([
      'error places[0].groups[0].at',
    ]);
  });

  it('reports an off-map place once, not again for each point that takes its position', () => {
    const places = [{ ...city, at: [2, 0.5] as [number, number] }];
    expect(check({ places, points: [pointA, { ...pointB, at: undefined, place: 'city' }] })).toEqual([
      'error places[0].at',
    ]);
  });

  it('finds milestones with an unknown parent or a parent that is itself a milestone', () => {
    expect(check({ points: [pointA, { ...pointB, parent: 'a' }], edges: [] })).toEqual([]);
    expect(check({ points: [pointA, { ...pointB, parent: 'nowhere' }], edges: [] })).toEqual([
      'error points[1].parent',
    ]);
    const c = { ...pointB, id: 'c', parent: 'b' };
    expect(check({ points: [pointA, { ...pointB, parent: 'a' }, c], edges: [] })).toEqual(['error points[2].parent']);
  });

  it('finds edges to or from a milestone', () => {
    expect(check({ points: [pointA, { ...pointB, parent: 'a' }] })).toEqual(['error edges[0].to']);
    expect(check({ points: [pointA, { ...pointB, parent: 'a' }], edges: [{ ...edge, from: 'b', to: 'a' }] })).toEqual([
      'error edges[0].from',
    ]);
  });

  it('finds impossible and invisible lifetimes', () => {
    expect(check({ points: [pointA, { ...pointB, end: '60 BCE' }], edges: [] })).toEqual(['error points[1].end']);
    expect(check({ points: [{ ...pointA, start: '1800', end: undefined }], edges: [] })).toEqual(['warning points[0]']);
  });

  it('warns when dim.from is before start', () => {
    const dim = { from: '60 BCE', reason: 'Quiet' };
    expect(check({ points: [{ ...pointA, dim }, pointB], edges: [] })).toEqual(['warning points[0].dim.from']);
  });

  it('errors when dim.from is after end', () => {
    const dim = { from: '10 BCE', reason: 'Quiet' };
    expect(check({ points: [{ ...pointA, end: '20 BCE', dim }, pointB], edges: [] })).toEqual([
      'error points[0].dim.from',
    ]);
  });

  it('warns when an edge outlives a point', () => {
    expect(check({ edges: [{ ...edge, start: '70 BCE', end: '60 CE' }] })).toEqual([
      'warning edges[0].start',
      'warning edges[0].end',
      'warning edges[0].start',
    ]);
  });

  it('lets an edge set out for a point that has not appeared yet', () => {
    const points = [pointA, { ...pointB, start: '10 BCE' }];
    expect(check({ points })).toEqual([]);
    expect(check({ points, edges: [{ ...edge, enter: { preset: 'draw', years: 5 } }] })).toEqual([
      'warning edges[0].start',
    ]);
  });

  it('finds points off the map', () => {
    expect(check({ points: [{ ...pointA, at: [12.5, 41.9] }], edges: [] })).toEqual(['error points[0].at']);
  });

  it('finds keyframes out of order', () => {
    expect(check({ territories: [{ ...territory, keyframes: [...territory.keyframes].reverse() }] })).toEqual([
      'error territories[0].keyframes[1].date',
    ]);
  });

  it('finds missing files, files outside the folder, and empty geometry', () => {
    const missing = check({}, { ...files, exists: () => false });
    expect(missing).toHaveLength(3);
    const media = [{ type: 'image' as const, src: 'assets/../../secret.png' }];
    expect(check({ points: [{ ...pointA, media }, pointB] })).toEqual(['error points[0].media[0].src']);
    expect(check({}, { ...files, readJson: () => ({}) })).toHaveLength(2);
  });

  it('finds a background whose size or proportions are wrong', () => {
    expect(check({}, { ...files, imageSize: () => ({ width: 1, height: 1 }) })).toEqual(['error background']);
    const projection = { type: 'equirectangular' as const, west: 0, south: 0, east: 10, north: 10 };
    expect(check({ background: { ...base.background, projection } })).toEqual(['warning background.projection']);
  });

  it('reports a theme font file that is missing', () => {
    const issues = checkMap(fixtureMap({ theme: { fontFiles: [{ family: 'X', src: 'assets/x.woff2' }] } }), {
      ...files,
      exists: (file) => file !== 'assets/x.woff2',
    });
    expect(issues.map(({ severity, path }) => `${severity} ${path}`)).toEqual(['error theme.fontFiles[0].src']);
  });

  it('rejects a font weight that is not CSS-safe', () => {
    const font = { family: 'X', src: 'assets/x.woff2' };
    expect(() => fixtureMap({ theme: { fontFiles: [{ ...font, weight: '400;}' }] } })).toThrow();
    expect(() => fixtureMap({ theme: { fontFiles: [{ ...font, weight: '400 700' }] } })).not.toThrow();
  });

  it('accepts a background narrowed by its standard parallel', () => {
    const width = Math.round(59 * Math.cos((38 * Math.PI) / 180) * 20);
    const projection = { type: 'equirectangular' as const, west: -10, south: 30, east: 49, north: 56 };
    const background = { ...base.background, width, height: 520 };
    const io = { ...files, imageSize: () => ({ width, height: 520 }) };
    const points = [
      { ...pointA, at: [0, 40] as [number, number] },
      { ...pointB, at: [10, 45] as [number, number] },
    ];
    expect(
      check({ points, background: { ...background, projection: { ...projection, standardParallel: 38 } } }, io),
    ).toEqual([]);
    expect(check({ points, background: { ...background, projection } }, io)).toEqual(['warning background.projection']);
  });
});

it('map.schema.json is up to date (run `pnpm schema`)', () => {
  expect(JSON.parse(readFileSync('map.schema.json', 'utf8'))).toEqual(JSON.parse(JSON.stringify(mapJsonSchema())));
});
