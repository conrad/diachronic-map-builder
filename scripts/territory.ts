/**
 * Brings territory shapes from a dataset into a map.
 *
 *   pnpm territory list --year "100 BCE" [--match rom]
 *   pnpm territory import --map rome --id rome-100bce --year "100 BCE" --where "SUBJECTO=Roman Republic"
 *   pnpm territory import --map rome --id gaul --file ./gaul.geojson [--where NAME=Gaul]
 *
 * --where may repeat; a feature matching any of them is included, and all matches merge into one shape.
 * --detail is the percentage of border points kept (default 100).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import mapshaper from 'mapshaper';
import { formatDate, parseDate } from '../src/core/index.ts';
import { fail, MAPS, ROOT, requireMap } from './lib.ts';

// Pinned so that an import gives the same borders whenever it is run.
const COMMIT = '2bc211ee968eef5706857a171e68c199ae47c80f';
const SOURCE = `https://raw.githubusercontent.com/aourednik/historical-basemaps/${COMMIT}`;

// Node allows 250ms per address by default, which a slow connection can miss on every one of them.
setDefaultAutoSelectFamilyAttemptTimeout(5000);

interface Feature {
  properties: Record<string, unknown> | null;
}
interface Dataset {
  text: string;
  features: Feature[];
  provenance: Record<string, unknown>;
}

async function cached(path: string): Promise<string> {
  const file = join(ROOT, '.cache', 'historical-basemaps', COMMIT, path.replaceAll('/', '_'));
  if (existsSync(file)) return readFileSync(file, 'utf8');
  const address = `${SOURCE}/${path}`;
  const response = await fetch(address).catch((error: Error) => fail(`Could not reach ${address}: ${error.message}`));
  if (!response.ok) fail(`Could not download ${address}: HTTP ${response.status}`);
  const text = await response.text();
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text);
  return text;
}

async function snapshot(yearText: string): Promise<Dataset> {
  const date = parseDate(yearText);
  if (!date) fail(`"${yearText}" is not a year. Use "100 BCE" or "1492".`);
  const index = await cached('index.json');
  const years = [
    ...new Set([...index.matchAll(/world_(bc)?(\d+)\.geojson/g)].map((m) => Number(m[2]) * (m[1] ? -1 : 1))),
  ];
  if (!years.includes(date.year)) {
    const nearest = years.sort((a, b) => Math.abs(a - date.year) - Math.abs(b - date.year)).slice(0, 6);
    const names = nearest.sort((a, b) => a - b).map((year) => formatDate({ year }));
    fail(`There is no snapshot for ${formatDate({ year: date.year })}. Nearest: ${names.join(', ')}`);
  }
  const path = `geojson/world_${date.year < 0 ? `bc${-date.year}` : date.year}.geojson`;
  const text = await cached(path);
  return {
    text,
    features: JSON.parse(text).features,
    provenance: { source: `${SOURCE}/${path}`, license: 'GPL-3.0', snapshot: formatDate({ year: date.year }) },
  };
}

function localFile(path: string): Dataset {
  if (!existsSync(path)) fail(`No such file: ${path}`);
  const text = readFileSync(path, 'utf8');
  const { features } = JSON.parse(text);
  if (!Array.isArray(features)) fail(`${path} is not a GeoJSON FeatureCollection.`);
  return { text, features, provenance: { source: path } };
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    map: { type: 'string' },
    id: { type: 'string' },
    year: { type: 'string' },
    file: { type: 'string' },
    where: { type: 'string', multiple: true, default: [] },
    match: { type: 'string', default: '' },
    detail: { type: 'string', default: '100' },
  },
});

const [command] = positionals;
if (command !== 'list' && command !== 'import')
  fail('Usage: pnpm territory <list|import> … (see scripts/territory.ts)');
if (!values.year === !values.file) fail('Give either --year or --file.');
const dataset = values.year ? await snapshot(values.year) : localFile(values.file as string);

if (command === 'list') {
  const lines = dataset.features
    .map(({ properties }) =>
      Object.entries(properties ?? {})
        .filter(([key, value]) => value !== null && value !== '' && key !== 'ABBREVN')
        .map(([key, value]) => `${key}=${value}`)
        .join(' | '),
    )
    .filter((line) => line.toLowerCase().includes(values.match.toLowerCase()));
  console.log([...new Set(lines)].sort().join('\n') || 'No features match.');
  process.exit();
}

const map = requireMap(values.map);
if (!/^[a-z0-9-]+$/.test(values.id ?? '')) fail('--id must be kebab-case; it names the geometry file.');
const detail = Number(values.detail);
if (!(detail > 0 && detail <= 100)) fail('--detail is a percentage from 1 to 100.');
if (!values.where.length && values.year)
  fail('Say which features to take with --where KEY=VALUE. Use `list` to see them.');

const conditions = values.where.map((condition) => {
  const split = condition.indexOf('=');
  if (split < 1) fail(`--where needs KEY=VALUE, not "${condition}".`);
  return [condition.slice(0, split), condition.slice(split + 1)] as const;
});
const matchesOf = ([key, value]: readonly [string, string]) =>
  dataset.features.filter(({ properties }) => String(properties?.[key]) === value);
for (const condition of conditions) {
  if (!matchesOf(condition).length)
    fail(`Nothing has ${condition.join('=')}. Use \`pnpm territory list\` to see what there is.`);
}
const selected = conditions.length ? [...new Set(conditions.flatMap(matchesOf))] : dataset.features;

const { projection } = map.background;
// Cut a little outside the frame so the cut itself never shows as a border.
const clip =
  projection.type === 'equirectangular'
    ? `-clip bbox=${projection.west - 2},${projection.south - 2},${projection.east + 2},${projection.north + 2}`
    : '';
const precision = projection.type === 'equirectangular' ? 0.001 : 0.0001;
const output = await mapshaper.applyCommands(
  `-i in.geojson ${clip} -dissolve2 -simplify ${detail}% keep-shapes -clean -o out.geojson format=geojson geojson-type=FeatureCollection precision=${precision}`,
  { 'in.geojson': JSON.stringify({ type: 'FeatureCollection', features: selected }) },
);
const shapes = JSON.parse(Buffer.from(output['out.geojson'] as Uint8Array).toString());
if (!shapes.features.some((feature: { geometry: unknown }) => feature.geometry))
  fail('Nothing left: those features lie outside the map.');

const target = join(MAPS, values.map as string, 'geometry', `${values.id}.geojson`);
mkdirSync(join(target, '..'), { recursive: true });
const existed = existsSync(target);
const provenance = { ...dataset.provenance, where: values.where, detail };
writeFileSync(target, `${JSON.stringify({ type: 'FeatureCollection', provenance, features: shapes.features })}\n`);
console.log(`${existed ? 'Replaced' : 'Created'} ${relative(ROOT, target)} from ${selected.length} feature(s).`);
console.log(`Reference it in a territory keyframe as "geometry/${values.id}.geojson".`);
