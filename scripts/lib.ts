import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkMap, type DiachronicMap, type Issue, parseMap } from '../src/core/index.ts';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
/** Folder of map folders. Set DIACHRONIC_MAPS to use maps kept outside this repo. */
export const MAPS = process.env.DIACHRONIC_MAPS ? resolve(process.env.DIACHRONIC_MAPS) : join(ROOT, 'maps');

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

export const mapNames = () =>
  readdirSync(MAPS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

/** Pixel size from a PNG or JPEG header; null for other formats. */
function imageSize(path: string): { width: number; height: number } | null {
  const bytes = readFileSync(path);
  if (bytes.length > 24 && bytes.toString('latin1', 1, 4) === 'PNG') {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    const marker = bytes.readUInt8(offset + 1);
    // SOF markers hold the size. C4, C8 and CC share the range but mean something else.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return null;
}

export function loadMap(name: string): { map: DiachronicMap | null; issues: Issue[] } {
  const folder = join(MAPS, name);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(join(folder, 'map.json'), 'utf8'));
  } catch (error) {
    return {
      map: null,
      issues: [{ severity: 'error', path: '(file)', message: `map.json: ${(error as Error).message}` }],
    };
  }
  const { map, issues } = parseMap(data);
  if (!map) return { map, issues };
  return {
    map,
    issues: checkMap(map, {
      exists: (path) => existsSync(join(folder, path)),
      readJson: (path) => JSON.parse(readFileSync(join(folder, path), 'utf8')),
      imageSize: (path) => imageSize(join(folder, path)),
    }),
  };
}

/** Loads a map for a tool that needs a valid one, or exits listing what is wrong. */
export function requireMap(name: string | undefined): DiachronicMap {
  if (!name || !mapNames().includes(name))
    fail(`Name a map with --map. Available: ${mapNames().join(', ') || '(none)'}`);
  const { map, issues } = loadMap(name);
  if (!map) fail(`${join(MAPS, name, 'map.json')} is invalid:\n${issues.map(formatIssue).join('\n')}`);
  return map;
}

export function formatIssue({ severity, path, message, hint }: Issue): string {
  return `  ${severity.padEnd(7)} ${path}: ${message}${hint ? `\n          ${hint}` : ''}`;
}
