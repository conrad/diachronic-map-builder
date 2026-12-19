import type { z } from 'zod';
import { type DiachronicMap, mapSchema } from './schema.ts';

type MapInput = z.input<typeof mapSchema>;

/** A small valid map for tests; pass fields to replace. */
export function mapInput(overrides: Partial<MapInput> = {}): MapInput {
  return {
    title: 'Test',
    background: { image: 'assets/bg.png', width: 400, height: 200, projection: { type: 'image' } },
    timeline: { start: '100 BCE', end: '100 CE', yearsPerSecond: 10 },
    points: [
      {
        id: 'a',
        label: 'A',
        at: [0.25, 0.5],
        start: '50 BCE',
        end: '50 CE',
        enter: { preset: 'fade', ms: 1000, easing: 'linear' },
      },
      { id: 'b', label: 'B', at: [0.75, 0.5], start: '50 BCE' },
    ],
    edges: [
      {
        id: 'a-b',
        from: 'a',
        to: 'b',
        start: '20 BCE',
        end: '20 CE',
        enter: { preset: 'draw', years: 10, easing: 'linear' },
      },
    ],
    territories: [
      {
        id: 't',
        label: 'T',
        color: '#112233',
        opacity: 0.5,
        keyframes: [
          { date: '80 BCE', geometry: 'geometry/one.geojson' },
          {
            date: '1 CE',
            geometry: 'geometry/two.geojson',
            color: '#445566',
            transition: { preset: 'crossfade', years: 20, easing: 'linear' },
          },
        ],
      },
    ],
    ...overrides,
  };
}

export const fixtureMap = (overrides?: Partial<MapInput>): DiachronicMap => mapSchema.parse(mapInput(overrides));
