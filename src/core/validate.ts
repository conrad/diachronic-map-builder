import { endOf, formatDate, startOf } from './dates.ts';
import { type FeatureCollection, ringsOf, toPixels } from './geometry.ts';
import { type DiachronicMap, mapSchema } from './schema.ts';

export interface Issue {
  /** Errors make the map wrong or unrenderable. Warnings are probably mistakes but may be intended. */
  severity: 'error' | 'warning';
  /** Where in map.json, e.g. "edges[2].from". */
  path: string;
  message: string;
  hint?: string;
}

/** Access to the map's own folder. Paths are relative to it. */
export interface MapFiles {
  exists(path: string): boolean;
  readJson(path: string): unknown;
  /** Pixel size, or null when the format is not one we can read. */
  imageSize(path: string): { width: number; height: number } | null;
}

const formatPath = (path: PropertyKey[]) =>
  path.map((key, i) => (typeof key === 'number' ? `[${key}]` : `${i ? '.' : ''}${String(key)}`)).join('') || '(root)';

export function parseMap(data: unknown): { map: DiachronicMap; issues: [] } | { map: null; issues: Issue[] } {
  const result = mapSchema.safeParse(data);
  if (result.success) return { map: result.data, issues: [] };
  return {
    map: null,
    issues: result.error.issues.map((issue) => ({
      severity: 'error',
      path: formatPath(issue.path),
      message: issue.message,
      hint: 'See map.schema.json for the allowed fields and values.',
    })),
  };
}

/** Checks that the schema cannot express. Run on a map that has already parsed. */
export function checkMap(map: DiachronicMap, files: MapFiles): Issue[] {
  const issues: Issue[] = [];
  const add = (severity: Issue['severity'], path: string, message: string, hint?: string) =>
    issues.push({ severity, path, message, hint });

  const { background, timeline } = map;
  const timelineStart = startOf(timeline.start);
  const timelineEnd = endOf(timeline.end);
  if (timelineEnd <= timelineStart) add('error', 'timeline.end', 'The timeline ends before it starts.');

  checkBackground();
  map.theme?.fontFiles?.forEach((font, i) => {
    checkFile(`theme.fontFiles[${i}].src`, font.src);
  });
  checkIds();

  timeline.chapters.forEach((chapter, i) => {
    const path = `timeline.chapters[${i}]`;
    const start = startOf(chapter.start);
    const previous = timeline.chapters[i - 1];
    if (previous && start <= startOf(previous.start)) {
      add(
        'error',
        `${path}.start`,
        `"${chapter.id}" starts no later than "${previous.id}" before it.`,
        'List chapters in date order, each starting after the one before.',
      );
    }
    if (start < timelineStart || start >= timelineEnd) {
      add('warning', `${path}.start`, `"${chapter.id}" starts outside the timeline, so playback never reaches it.`);
    }
  });

  map.places.forEach((place, i) => {
    const path = `places[${i}]`;
    checkPosition(`${path}.at`, place.id, place.at);
    if (place.column.at) checkPosition(`${path}.column.at`, place.id, place.column.at);
    const groups = new Set<string>();
    place.groups.forEach((group, j) => {
      if (groups.has(group.id))
        add('error', `${path}.groups[${j}].id`, `"${place.id}" already has a group "${group.id}".`);
      groups.add(group.id);
      if (group.at) checkPosition(`${path}.groups[${j}].at`, place.id, group.at);
    });
  });

  map.points.forEach((point, i) => {
    const path = `points[${i}]`;
    checkLifetime(path, point);
    // A point that takes its position from its place would only repeat the place's own error.
    const home = map.places.find((p) => p.id === point.place);
    if (!home || home.at[0] !== point.at[0] || home.at[1] !== point.at[1]) {
      checkPosition(`${path}.at`, point.id, point.at);
    }
    if (point.dim) {
      if (startOf(point.dim.from) < startOf(point.start)) {
        add(
          'warning',
          `${path}.dim.from`,
          `"${point.id}" is dimmed from before it starts, so it never shows undimmed.`,
        );
      } else if (point.end && startOf(point.dim.from) > endOf(point.end)) {
        add('error', `${path}.dim.from`, `"${point.id}" is dimmed after it ends, so the dimming never shows.`);
      }
    }
    if (point.exit.preset === 'card') {
      add(
        'warning',
        `${path}.exit.preset`,
        `"${point.id}" leaves with the "card" preset, so its arrival card would show again.`,
        'Use "fade".',
      );
    } else if (point.card?.length && point.enter.preset !== 'card') {
      add(
        'warning',
        `${path}.card`,
        `"${point.id}" has card lines, but no arrival card shows them.`,
        'Set `enter: { "preset": "card" }`.',
      );
    }
    if (point.parent !== undefined) {
      const parent = map.points.find((p) => p.id === point.parent);
      if (!parent) {
        const ids = map.points.map((p) => p.id).join(', ');
        add('error', `${path}.parent`, `There is no point with id "${point.parent}".`, `Point ids: ${ids}`);
      } else if (parent.parent !== undefined) {
        add(
          'error',
          `${path}.parent`,
          `"${parent.id}" is itself a milestone of "${parent.parent}".`,
          'A milestone belongs to a point that is not a milestone.',
        );
      }
    }
    if (point.group !== undefined) {
      const place = map.places.find((p) => p.id === point.place);
      if (!place) {
        add(
          'error',
          `${path}.group`,
          `"${point.id}" has a group but no place.`,
          'Groups belong to a place; set `place`.',
        );
      } else if (!place.groups.some((group) => group.id === point.group)) {
        const ids = place.groups.map((group) => group.id).join(', ');
        add(
          'error',
          `${path}.group`,
          `The place "${place.id}" has no group "${point.group}".`,
          `Its groups: ${ids || '(none)'}`,
        );
      }
    }
    point.media.forEach((item, j) => {
      if (item.src.startsWith('assets/')) checkFile(`${path}.media[${j}].src`, item.src);
    });
  });

  map.edges.forEach((edge, i) => {
    const path = `edges[${i}]`;
    checkLifetime(path, edge);
    if (edge.from === edge.to) add('error', path, `"${edge.id}" connects "${edge.from}" to itself.`);
    for (const side of ['from', 'to'] as const) {
      const point = map.points.find((p) => p.id === edge[side]);
      if (!point) {
        const ids = map.points.map((p) => p.id).join(', ');
        add('error', `${path}.${side}`, `There is no point with id "${edge[side]}".`, `Point ids: ${ids || '(none)'}`);
        continue;
      }
      if (point.parent !== undefined) {
        add(
          'error',
          `${path}.${side}`,
          `"${point.id}" is a milestone of "${point.parent}", and milestones have no connections.`,
          'Connect the point it belongs to instead.',
        );
        continue;
      }
      // A line drawn over timeline years may set out before its destination appears, but not arrive before.
      const travel = side === 'to' && edge.enter.preset === 'draw' ? (edge.enter.years ?? 0) : 0;
      if (startOf(edge.start) + travel < startOf(point.start)) {
        const when = formatDate(point.start);
        add(
          'warning',
          `${path}.start`,
          `"${edge.id}" reaches its point "${point.id}" before that point appears (${when}).`,
        );
      }
      if (point.end && (!edge.end || endOf(edge.end) > endOf(point.end))) {
        const when = formatDate(point.end);
        add('warning', `${path}.end`, `"${edge.id}" is still visible after its point "${point.id}" ends (${when}).`);
      }
    }
  });

  map.territories.forEach((territory, i) => {
    const path = `territories[${i}]`;
    const first = territory.keyframes[0];
    const last = territory.keyframes.at(-1);
    if (first) checkLifetime(path, { id: territory.id, start: first.date, end: territory.end });
    if (last && territory.end && endOf(territory.end) <= startOf(last.date)) {
      add('error', `${path}.end`, `"${territory.id}" ends before its last keyframe.`);
    }
    territory.keyframes.forEach((keyframe, j) => {
      const at = `${path}.keyframes[${j}]`;
      checkGeometry(`${at}.geometry`, keyframe.geometry);
      const next = territory.keyframes[j + 1];
      if (!next) return;
      const gap = startOf(next.date) - startOf(keyframe.date);
      if (gap <= 0) {
        add('error', `${path}.keyframes[${j + 1}].date`, 'Keyframes must be in date order, with no repeated dates.');
      } else if ((keyframe.transition.years ?? 0) > gap) {
        add('warning', `${at}.transition.years`, `The transition is cut off by the next keyframe, ${gap} years later.`);
      }
    });
  });

  return issues;

  function checkBackground() {
    if (checkFile('background.image', background.image)) {
      const size = files.imageSize(background.image);
      if (size && (size.width !== background.width || size.height !== background.height)) {
        add(
          'error',
          'background',
          `The image is ${size.width}x${size.height}, not the stated size.`,
          'Fix width and height.',
        );
      }
    }
    if (background.projection.type !== 'equirectangular') return;
    const { west, south, east, north } = background.projection;
    if (east <= west || north <= south) {
      add('error', 'background.projection', 'east must be greater than west, and north greater than south.');
      return;
    }
    const narrowing = Math.cos(((background.projection.standardParallel ?? 0) * Math.PI) / 180);
    const stretch = background.width / background.height / (((east - west) / (north - south)) * narrowing);
    if (Math.abs(stretch - 1) > 0.02) {
      add(
        'warning',
        'background.projection',
        `The bounds and the image have different proportions (off by a factor of ${stretch.toFixed(2)}).`,
        'An equirectangular image has the same pixels per degree both ways. Check the bounds and the projection.',
      );
    }
  }

  function checkIds() {
    const seen = new Map<string, string>();
    for (const kind of ['points', 'edges', 'territories', 'places'] as const) {
      map[kind].forEach(({ id }, i) => {
        const path = `${kind}[${i}].id`;
        const earlier = seen.get(id);
        if (earlier) add('error', path, `The id "${id}" is already used at ${earlier}.`);
        else seen.set(id, path);
      });
    }
    timeline.chapters.forEach(({ id }, i) => {
      const path = `timeline.chapters[${i}].id`;
      const earlier = seen.get(id);
      if (earlier) add('error', path, `The id "${id}" is already used at ${earlier}.`);
      else seen.set(id, path);
    });
  }

  function checkPosition(path: string, id: string, at: [number, number]) {
    const [x, y] = toPixels(background, at);
    if (x < 0 || y < 0 || x > background.width || y > background.height) {
      add(
        'error',
        path,
        `"${id}" at [${at.join(', ')}] is outside the background.`,
        background.projection.type === 'equirectangular'
          ? 'Positions are [longitude, latitude], in that order.'
          : 'Positions are [x, y] fractions between 0 and 1.',
      );
    }
  }

  function checkLifetime(path: string, item: Pick<DiachronicMap['points'][number], 'id' | 'start' | 'end'>) {
    const start = startOf(item.start);
    const end = item.end ? endOf(item.end) : Number.POSITIVE_INFINITY;
    if (end <= start) {
      add(
        'error',
        `${path}.end`,
        `"${item.id}" ends before it starts.`,
        'BCE years count down: 264 BCE comes before 241 BCE.',
      );
    } else if (end <= timelineStart || start >= timelineEnd) {
      add('warning', path, `"${item.id}" is never visible: it falls outside the timeline.`);
    }
  }

  function checkFile(path: string, file: string): boolean {
    if (!file.split('/').includes('..') && files.exists(file)) return true;
    add('error', path, `The file "${file}" is not in the map's folder.`);
    return false;
  }

  function checkGeometry(path: string, file: string) {
    if (!checkFile(path, file)) return;
    let rings: unknown[] = [];
    try {
      rings = ringsOf(files.readJson(file) as FeatureCollection);
    } catch {
      // Reported below along with files that parse but hold no polygons.
    }
    if (!rings.length) {
      add(
        'error',
        path,
        `"${file}" is not a GeoJSON FeatureCollection containing polygons.`,
        'Recreate it with `pnpm territory import`.',
      );
    }
  }
}
