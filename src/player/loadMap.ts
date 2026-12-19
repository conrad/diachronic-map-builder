import { type DiachronicMap, type FeatureCollection, type Issue, parseMap, shapePath } from '../core/index.ts';

// Vite resolves these at build time, so adding a folder under maps/ is all it takes to add a map.
const documents = import.meta.glob<unknown>('/maps/*/map.json', { import: 'default' });
const files = import.meta.glob<string>(['/maps/*/assets/**/*', '/maps/*/geometry/*.geojson'], {
  query: '?url',
  import: 'default',
  eager: true,
});

export interface LoadedMap {
  map: DiachronicMap;
  /** Turns a path from map.json into a URL. */
  url: (path: string) => string;
  /** SVG path data by geometry path. */
  shapes: Map<string, string>;
}

export class InvalidMapError extends Error {
  readonly issues: Issue[];
  constructor(issues: Issue[]) {
    super('map.json is invalid');
    this.issues = issues;
  }
}

export const mapNames = Object.keys(documents).map((path) => path.split('/')[2] as string);

export async function loadMap(name: string): Promise<LoadedMap> {
  const { map, issues } = parseMap(await documents[`/maps/${name}/map.json`]?.());
  if (!map) throw new InvalidMapError(issues);
  const url = (path: string) => (path.startsWith('https://') ? path : (files[`/maps/${name}/${path}`] ?? path));
  const paths = new Set(map.territories.flatMap((t) => t.keyframes.map((k) => k.geometry)));
  const shapes = await Promise.all(
    [...paths].map(async (path) => {
      const response = await fetch(url(path));
      if (!response.ok) throw new Error(`Could not load ${path}`);
      return [path, shapePath(map.background, (await response.json()) as FeatureCollection)] as const;
    }),
  );
  return { map, url, shapes: new Map(shapes) };
}
