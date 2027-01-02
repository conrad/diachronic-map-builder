import { describe, expect, it } from 'vitest';
import { fixtureMap } from '../core/fixture.ts';
import type { Position } from '../core/index.ts';
import {
  type Extent,
  type Framing,
  frameMap,
  panView,
  placeExtents,
  resolveView,
  type Size,
  type View,
  zoomView,
} from './framing.ts';
import { circleRadius } from './PlaceCircle.tsx';

const island: Size = { width: 1200, height: 800 };
const phone: Size = { width: 390, height: 480 };

/** A place at a share of the background, with the given room at its sides and 30 px above and below. */
const place = (background: Size, x: number, y: number, side = 33): Extent => ({
  at: [x * background.width, y * background.height],
  left: side,
  right: side,
  top: 30,
  bottom: 30,
});

const demo = [place(island, 0.23, 0.56), place(island, 0.72, 0.73), place(island, 0.44, 0.66)];

const wide: Size = { width: 2870, height: 1000 };
const twenty = Array.from({ length: 20 }, (_, i) =>
  place(wide, 0.2 + (0.45 * i) / 19, 0.3 + (0.4 * ((i * 7) % 20)) / 19, 43),
);

const onScreen = (view: View, stage: Size, { at, left, right, top, bottom }: Extent) => {
  const x = at[0] * view.k + view.x;
  const y = at[1] * view.k + view.y;
  const slack = 0.01;
  return (
    x - left >= -slack && x + right <= stage.width + slack && y - top >= -slack && y + bottom <= stage.height + slack
  );
};

const expectAllOnScreen = (view: View, stage: Size, extents: readonly Extent[]) => {
  for (const extent of extents) expect(onScreen(view, stage, extent), `place at ${extent.at}`).toBe(true);
};

const centre = (stage: Size): Position => [stage.width / 2, stage.height / 2];

const wholeFit = (background: Size, stage: Size) =>
  Math.min(stage.width / background.width, stage.height / background.height);

describe('the start view with places', () => {
  it('starts on the places rather than the whole background, centred on them', () => {
    const { start } = frameMap(island, phone, demo);
    expect(start.k).toBeGreaterThan(wholeFit(island, phone));
    const left = Math.min(...demo.map(({ at, left }) => at[0] * start.k + start.x - left));
    const right = Math.max(...demo.map(({ at, right }) => at[0] * start.k + start.x + right));
    expect(left).toBeCloseTo(phone.width - right, 5);
    expect(left).toBeCloseTo(0, 5);
  });

  it('draws a wide map clearly taller at 390x844', () => {
    const { start } = frameMap(wide, phone, twenty);
    expect(wide.height * start.k).toBeGreaterThan(1.5 * wide.height * wholeFit(wide, phone));
    expectAllOnScreen(start, phone, twenty);
  });

  const portrait: Size = { width: 600, height: 1600 };
  const cases: [string, Size, Extent[]][] = [
    ['places part of the way across', island, demo],
    ['twenty places on a wide background', wide, twenty],
    ['places at both edges', island, [place(island, 0.01, 0.5), place(island, 0.99, 0.5)]],
    [
      'a place in each corner',
      island,
      [place(island, 0, 0), place(island, 1, 0), place(island, 0, 1), place(island, 1, 1)],
    ],
    ['places in a horizontal line', island, [place(island, 0.2, 0.5), place(island, 0.8, 0.5)]],
    ['places in a vertical line', island, [place(island, 0.5, 0.1), place(island, 0.5, 0.9)]],
    ['two places at one spot', island, [place(island, 0.4, 0.4), place(island, 0.4, 0.4, 60)]],
    ['one place', island, [place(island, 0.9, 0.9)]],
    ['a portrait background', portrait, [place(portrait, 0.1, 0.05), place(portrait, 0.9, 0.95)]],
    // The place with the widest label need not be the outermost one.
    ['a wide label just inside the edge', island, [place(island, 0.1, 0.5, 20), place(island, 0.12, 0.5, 90)]],
  ];

  it.each(cases)('has every place on screen: %s', (_, background, extents) => {
    const framing = frameMap(background, phone, extents);
    expectAllOnScreen(framing.start, phone, extents);
    expect(resolveView(framing, null)).toEqual(framing.start);
  });

  it('is never closer than four times the whole fit', () => {
    const { start, max } = frameMap(island, phone, [place(island, 0.5, 0.5)]);
    expect(start.k).toBeCloseTo(4 * wholeFit(island, phone));
    expect(max).toBeCloseTo(12 * wholeFit(island, phone));
  });

  it('caps the room for a very long label, so the map does not shrink without limit', () => {
    const extents = [place(island, 0.3, 0.5, 5000), place(island, 0.7, 0.5, 5000)];
    const { start } = frameMap(island, phone, extents);
    // A quarter of the stage on each side leaves half of it for the distance between them.
    expect(start.k).toBeCloseTo(phone.width / 2 / (0.4 * island.width));
  });

  it('holds the whole background too, when its places push the start further out than the fit', () => {
    const extents = [place(island, 0, 0.5, 90), place(island, 0.9, 0.5, 22)];
    const { start } = frameMap(island, phone, extents);
    expect(start.k).toBeLessThan(wholeFit(island, phone));
    expect(start.x).toBeGreaterThanOrEqual(0);
    expect(start.x + island.width * start.k).toBeLessThanOrEqual(phone.width + 0.01);
    expectAllOnScreen(start, phone, extents);
  });

  // Every pair of places limits the zoom, which is too many limits to pass to one function call.
  it('frames a map with a thousand places', () => {
    const extents = Array.from({ length: 1000 }, (_, i) =>
      place(island, 0.2 + i / 2000, 0.2 + ((i * 7) % 1000) / 2000),
    );
    expectAllOnScreen(frameMap(island, phone, extents).start, phone, extents);
  }, 2000);

  it('keeps every place on screen when the map area changes size', () => {
    for (const stage of [phone, { width: 390, height: 240 }, { width: 360, height: 225 }]) {
      for (const [background, extents] of [
        [island, demo],
        [wide, twenty],
      ] as const) {
        expectAllOnScreen(resolveView(frameMap(background, stage, extents), null), stage, extents);
      }
    }
  });
});

describe('panning and zooming with places', () => {
  /** Zooms about the centre to the zoom, then drags the place to the middle of the stage. */
  const bringIntoView = (framing: Framing, stage: Size, extent: Extent, k: number) => {
    const start = resolveView(framing, null);
    const zoomed = resolveView(framing, zoomView(framing, start, centre(stage), k / start.k));
    const dx = stage.width / 2 - (extent.at[0] * zoomed.k + zoomed.x);
    const dy = stage.height / 2 - (extent.at[1] * zoomed.k + zoomed.y);
    return resolveView(framing, panView(framing, zoomed, dx, dy));
  };

  it('can bring every place on screen at any zoom from the start up, including one at the edge', () => {
    const extents = [...demo, place(island, 0.995, 0.005, 30)];
    const framing = frameMap(island, phone, extents);
    for (const k of [framing.start.k, framing.start.k * 1.5, framing.start.k * 3, framing.max]) {
      for (const extent of extents) {
        const view = bringIntoView(framing, phone, extent, k);
        expect(view.k).toBeCloseTo(k);
        expect(onScreen(view, phone, extent), `place at ${extent.at}, zoom ${k}`).toBe(true);
      }
    }
  });

  it('is back at the start after zooming in and out again', () => {
    const framing = frameMap(island, phone, demo);
    const closer = zoomView(framing, framing.start, centre(phone), 1.5);
    expect(closer?.k).toBeCloseTo(framing.start.k * 1.5);
    expect(zoomView(framing, resolveView(framing, closer), centre(phone), 1 / 1.5)).toBeNull();
  });

  it('zooms out past the start, as far as the whole background', () => {
    const framing = frameMap(island, phone, demo);
    const out = zoomView(framing, framing.start, centre(phone), 1 / 1.5);
    expect(out?.k).toBeLessThan(framing.start.k);
    const furthest = zoomView(framing, framing.start, centre(phone), 0.001);
    expect(furthest?.k).toBeCloseTo(wholeFit(island, phone));
    expect(resolveView(framing, furthest).k).toBeCloseTo(wholeFit(island, phone));
  });

  it('shows all of the background fully zoomed out, even with a place at its edge', () => {
    const framing = frameMap(wide, phone, [place(wide, 0.03, 0.5, 43), place(wide, 0.4, 0.6, 43)]);
    const furthest = resolveView(framing, zoomView(framing, framing.start, centre(phone), 0.001));
    expect(furthest.k).toBeCloseTo(wholeFit(wide, phone));
    expect(furthest.x).toBeCloseTo(0);
    expect(furthest.y).toBeCloseTo((phone.height - wide.height * furthest.k) / 2);
  });

  it('stays fully zoomed out when the map area shrinks or grows', () => {
    const square: Size = { width: 1000, height: 1000 };
    const extents = [place(square, 0.5, 0.85)];
    const sheet: Size = { width: 390, height: 240 };
    for (const [before, after] of [
      [phone, sheet],
      [sheet, phone],
    ] as const) {
      const framing = frameMap(square, before, extents);
      const furthest = zoomView(framing, framing.start, centre(before), 0.001);
      expect(resolveView(frameMap(square, after, extents), furthest).k).toBeCloseTo(wholeFit(square, after));
    }
  });

  it('drags from a start closer than the whole fit', () => {
    const framing = frameMap(island, phone, demo);
    const moved = panView(framing, framing.start, -40, 0);
    expect(moved?.x).toBeCloseTo(framing.start.x - 40);
    expect(moved?.y).toBeCloseTo(framing.start.y);
  });

  it('stores nothing for a drag with the map as far out as it goes', () => {
    const framing = frameMap(island, phone, demo);
    const furthest = resolveView(framing, zoomView(framing, framing.start, centre(phone), 0.001));
    expect(panView(framing, furthest, 30, 0)).toBeNull();
  });
});

describe('without places, as on the computer layout', () => {
  // The numbers are those of the fit, `min(width / background width, height / background height)`, and its limits.
  const background = { width: 1200, height: 800 };
  const byWidth = frameMap(background, { width: 600, height: 500 }, []);
  const byHeight = frameMap(background, { width: 1400, height: 600 }, []);

  it('starts with the whole background fitted and centred', () => {
    expect(byWidth.start).toEqual({ x: 0, y: 50, k: 0.5 });
    expect([byWidth.min, byWidth.max]).toEqual([0.5, 6]);
    expect(byHeight.start).toEqual({ x: 250, y: 0, k: 0.75 });
    expect([byHeight.min, byHeight.max]).toEqual([0.75, 9]);
  });

  it('keeps a zoomed map within the background edges', () => {
    const view = { x: -100, y: -100, k: 1 };
    expect(panView(byWidth, view, 5000, 5000)).toEqual({ x: 0, y: 0, k: 1 });
    expect(panView(byWidth, view, -5000, -5000)).toEqual({ x: -600, y: -300, k: 1 });
    expect(panView(byWidth, view, -10, 20)).toEqual({ x: -110, y: -80, k: 1 });
  });

  it('zooms about a point, and stores nothing once fully out', () => {
    const closer = zoomView(byWidth, byWidth.start, [300, 250], 2);
    expect(closer).toEqual({ x: -300, y: -150, k: 1 });
    expect(zoomView(byWidth, resolveView(byWidth, closer), [10, 10], 0.01)).toBeNull();
    expect(zoomView(byWidth, byWidth.start, [300, 250], 100)?.k).toBe(6);
  });

  it('draws a stored view below the fit as the fit, and does not drag it', () => {
    expect(resolveView(byWidth, { x: -40, y: -40, k: 0.2 })).toEqual(byWidth.start);
    expect(panView(byWidth, byWidth.start, 60, 0)).toBeNull();
  });

  it('is empty before the stage has a size', () => {
    const framing = frameMap(background, { width: 0, height: 0 }, demo);
    expect(framing.start).toEqual({ x: 0, y: 0, k: 0 });
    expect(zoomView(framing, framing.start, [0, 0], 1.5)).toBeNull();
  });
});

describe('the room each place needs', () => {
  const measure = (label: string) => label.length * 7;
  const point = (id: string, where: string, extra: object = {}) => ({
    id,
    label: id,
    start: '1 CE',
    place: where,
    ...extra,
  });
  const extentsOf = (places: object[], points: object[], background?: object) =>
    placeExtents(
      fixtureMap({
        edges: [],
        territories: [],
        places: places as never,
        points: points as never,
        ...(background ? { background: background as never } : {}),
      }),
      measure,
    );
  const city = { id: 'city', label: 'City', at: [0.25, 0.5] };

  it('leaves the sides to the circle under a short label, and to the label when it is wider', () => {
    const [short] = extentsOf([city], [point('a', 'city')]);
    expect(short?.left).toBeCloseTo(Math.max(circleRadius(1), 14) + 8);
    const [long] = extentsOf([{ ...city, label: 'A very long place name' }], [point('a', 'city')]);
    expect(long?.left).toBeCloseTo((22 * 7) / 2 + 8);
    expect(long?.right).toBe(long?.left);
  });

  it('grows with the number of names the place can list', () => {
    const [one] = extentsOf([city], [point('a', 'city')]);
    const [nine] = extentsOf(
      [city],
      Array.from({ length: 9 }, (_, i) => point(`p${i}`, 'city')),
    );
    expect(one).toMatchObject({ top: circleRadius(1) + 8, bottom: circleRadius(1) + 9 + 9 + 8 });
    expect(nine).toMatchObject({ top: circleRadius(9) + 8, bottom: circleRadius(9) + 9 + 9 + 8 });
    expect(nine?.left).toBeGreaterThan(one?.left ?? Number.NaN);
  });

  it('counts names whenever they show, so that playback cannot move the view', () => {
    const [extent] = extentsOf(
      [city],
      [point('early', 'city', { start: '90 BCE', end: '80 BCE' }), point('late', 'city', { start: '90 CE' })],
    );
    expect(extent?.top).toBe(circleRadius(2) + 8);
    expect(extent?.at).toEqual([100, 100]);
  });

  it('ignores a place that never draws a circle', () => {
    const extents = extentsOf(
      [city, { id: 'town', label: 'Town', at: [0.5, 0.5] }, { id: 'empty', label: 'Empty', at: [0.9, 0.9] }],
      [point('a', 'city'), point('milestone', 'town', { parent: 'a' })],
    );
    expect(extents.map(({ at }) => at)).toEqual([[100, 100]]);
  });

  it('finds a place on a map of longitudes and latitudes', () => {
    const [extent] = extentsOf([{ id: 'city', label: 'City', at: [5, 45] }], [point('a', 'city', { at: undefined })], {
      image: 'assets/bg.png',
      width: 400,
      height: 200,
      projection: { type: 'equirectangular', west: 0, east: 20, south: 40, north: 50 },
    });
    expect(extent?.at).toEqual([100, 100]);
  });
});
