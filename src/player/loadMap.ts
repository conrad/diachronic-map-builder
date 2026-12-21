import { type DiachronicMap, type FeatureCollection, type Issue, parseMap, shapePath } from '../core/index.ts';

// Vite resolves these at build time, so adding a folder under the maps folder (the @maps alias, set by
// DIACHRONIC_MAPS in vite.config.ts) is all it takes to add a map. Vite keys an aliased glob by each file's path
// relative to the project root, which varies, so the keys are normalised below to `<name>/<path in the map>`.
const documents = import.meta.glob<unknown>('@maps/*/map.json', { import: 'default' });
const rawFiles = import.meta.glob<string>(['@maps/*/assets/**/*', '@maps/*/geometry/*.geojson'], {
  query: '?url',
  import: 'default',
  eager: true,
});

const suffix = '/map.json';
const folderOf = (key: string) => key.slice(0, -suffix.length);
const firstFolder = folderOf(Object.keys(documents)[0] ?? '/map.json');
const base = firstFolder.slice(0, firstFolder.lastIndexOf('/') + 1);
const files = Object.fromEntries(Object.entries(rawFiles).map(([key, url]) => [key.slice(base.length), url]));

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

export const mapNames = Object.keys(documents).map((path) => folderOf(path).slice(base.length));

export async function loadMap(name: string): Promise<LoadedMap> {
  const { map, issues } = parseMap(await documents[`${base}${name}/map.json`]?.());
  if (!map) throw new InvalidMapError(issues);
  const url = (path: string) => (path.startsWith('https://') ? path : (files[`${name}/${path}`] ?? path));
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
