import { expect, it } from 'vitest';
import { edgeGeometry, fromPixels, shapePath, toPixels } from './geometry.ts';
import type { Background } from './schema.ts';

const base = { image: 'assets/bg.png', width: 400, height: 200 };
const geo: Background = { ...base, projection: { type: 'equirectangular', west: -20, south: 10, east: 20, north: 30 } };
const picture: Background = { ...base, projection: { type: 'image' } };

it('places positions, with north and the image origin at the top', () => {
  expect(toPixels(geo, [-20, 30])).toEqual([0, 0]);
  expect(toPixels(geo, [0, 15])).toEqual([200, 150]);
  expect(toPixels(picture, [0.25, 0.75])).toEqual([100, 150]);
});

it.each([geo, picture])('round-trips through pixels', (background) => {
  const [x, y] = toPixels(background, fromPixels(background, [123, 45]));
  expect(x).toBeCloseTo(123);
  expect(y).toBeCloseTo(45);
});

it('draws polygons, multipolygons and collections', () => {
  const triangle = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
  ];
  const collection = (geometry: object) => ({
    type: 'FeatureCollection' as const,
    features: [{ type: 'Feature' as const, geometry: geometry as never }],
  });
  const expected = 'M0.00 0.00L400.00 0.00L400.00 200.00L0.00 0.00Z';
  expect(shapePath(picture, collection({ type: 'Polygon', coordinates: triangle }))).toBe(expected);
  expect(shapePath(picture, collection({ type: 'MultiPolygon', coordinates: [triangle] }))).toBe(expected);
  expect(
    shapePath(
      picture,
      collection({ type: 'GeometryCollection', geometries: [{ type: 'Polygon', coordinates: triangle }] }),
    ),
  ).toBe(expected);
});

it('cuts an edge short without changing its route', () => {
  expect(edgeGeometry([0, 0], [100, 0], 0, 0.5).tip).toEqual([50, 0]);
  expect(edgeGeometry([0, 0], [100, 0], 0.4, 1)).toMatchObject({ path: 'M0 0Q50 -40 100 0', tip: [100, 0] });
  // Halfway along a quadratic curve sits halfway between the chord and the control point.
  expect(edgeGeometry([0, 0], [100, 0], 0.4, 0.5)).toMatchObject({ tip: [50, -20], angle: 0 });
});

it('stops an edge short of a marker when asked', () => {
  expect(edgeGeometry([0, 0], [100, 0], 0, 1, 20).tip).toEqual([80, 0]);
  const { tip } = edgeGeometry([0, 0], [300, 0], 0.4, 1, 20);
  expect(Math.hypot(300 - tip[0], tip[1])).toBeCloseTo(20, 0);
});
