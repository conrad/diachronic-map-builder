import { z } from 'zod';
import { DATE_HELP, dateProblem, type HistoricalDate, parseDate } from './dates.ts';
import { easings, edgePresets, keysOf, pointPresets } from './presets.ts';

/** The map.json format. This is the single source of truth; map.schema.json is generated from it. */

const structuredDate = z
  .strictObject({
    year: z.int().describe('Negative for BCE: -300 is 300 BCE. Never 0.'),
    month: z.int().min(1).max(12).optional(),
    day: z.int().min(1).max(31).optional(),
    approx: z.boolean().optional().describe('Displays as "c."'),
  })
  .superRefine((date, ctx) => {
    const problem = dateProblem(date);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

const dateString = z.string().transform((text, ctx): HistoricalDate => {
  const date = parseDate(text);
  if (date) return date;
  ctx.addIssue({ code: 'custom', message: `"${text}" is not a recognised date; ${DATE_HELP}` });
  return z.NEVER;
});

// Dispatching on type keeps error messages specific; a plain union reports only "invalid input".
const date = z
  .union([structuredDate, dateString], {
    error: (issue) => {
      const nested = (issue as { errors?: { message: string; path: PropertyKey[] }[][] }).errors ?? [];
      const relevant = nested[typeof issue.input === 'string' ? 1 : 0] ?? [];
      const text = relevant.map((e) => [...e.path, e.message].join(': ')).join('; ');
      return `Invalid date: ${text || DATE_HELP}`;
    },
  })
  .describe(`A date at any precision. Object form is canonical; as a string, ${DATE_HELP}.`);

const id = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'ids are kebab-case: lowercase letters, digits and single hyphens')
  .describe('Unique across all points, edges and territories in the map.');

const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'colors are 6-digit hex, like "#b3261e"');

const position = z
  .tuple([z.number(), z.number()])
  .describe(
    '[longitude, latitude] for equirectangular backgrounds; [x, y] fractions from the top left for image ones.',
  );

const timing = {
  ms: z.number().min(0).optional().describe('Real time during playback. Scrubbing skips straight to the end state.'),
  years: z.number().min(0).optional().describe('Timeline time, so it scrubs. For change that itself took time.'),
  easing: z.enum(keysOf(easings)).default('ease-out'),
};
const oneClock = (a: { ms?: number; years?: number }) => a.ms === undefined || a.years === undefined;
const oneClockMessage = 'set either ms or years, not both';

const animation = <T extends string>(presets: [T], preset: NoInfer<T>, ms: number) =>
  z
    .strictObject({ preset: z.enum(presets), ...timing })
    .refine(oneClock, oneClockMessage)
    .transform((a) => (a.ms === undefined && a.years === undefined ? { ...a, ms } : a))
    .prefault({ preset });

const media = z.strictObject({
  type: z.enum(['image', 'video', 'audio']),
  src: z
    .string()
    .regex(/^(assets\/|https:\/\/)/, 'src is a path starting with "assets/" or an https:// URL')
    .describe('YouTube and Vimeo page URLs are embedded when type is "video".'),
  alt: z.string().optional().describe('Describes an image for people who cannot see it.'),
  caption: z.string().optional(),
  source: z.string().optional().describe('URL or citation for where it came from.'),
  license: z.string().optional(),
  credit: z.string().optional(),
});

const lifetime = {
  start: date.describe('Visible from the beginning of this date.'),
  end: date.optional().describe('Visible through the end of this date. Omit to stay until the timeline ends.'),
};

const CARD_MS = 3500;

/** The color of a point, edge or place that sets none. */
export const DEFAULT_COLOR = '#7a1f1f';

const point = z.strictObject({
  id,
  label: z.string().min(1),
  at: position.optional().describe('Required unless the point has a place, which supplies it when omitted.'),
  ...lifetime,
  place: z
    .string()
    .optional()
    .describe("Place id. The point is listed by name in that place's column instead of drawn as a marker at `at`."),
  group: z.string().optional().describe('Id of a group declared by the place. Its name is listed under that heading.'),
  parent: z
    .string()
    .optional()
    .describe(
      "Id of another point. Makes this point a milestone of it: listed in that point's panel, and drawn only while it is selected.",
    ),
  dim: z
    .strictObject({
      from: date.describe('From the beginning of this date the point is drawn dimmer.'),
      reason: z.string().min(1).describe('Shown in the panel as "Less active since {from}: {reason}".'),
    })
    .optional()
    .describe('Dims the point from a date on, for an artist or event that has gone quiet. Ignored on milestones.'),
  marker: z
    .enum(['dot', 'star'])
    .default('dot')
    .describe('"star" marks an event: a star instead of a dot, or a star before the name in a place column.'),
  description: z.string().optional().describe('Plain text for the detail panel. A blank line starts a new paragraph.'),
  media: z.array(media).default([]).describe('The first image doubles as the marker thumbnail.'),
  color: color.default(DEFAULT_COLOR),
  labelSide: z
    .enum(['right', 'left', 'top', 'bottom'])
    .default('right')
    .describe('Change to avoid overlapping labels.'),
  card: z
    .array(z.string())
    .max(2)
    .optional()
    .describe(
      `Up to two lines under the name on the arrival card. Used by the \`card\` enter preset, which lasts ${CARD_MS} ms unless \`ms\` or \`years\` is set.`,
    ),
  // `animation` has one default, so the card preset's longer one is filled in before it runs.
  enter: z.preprocess(
    (raw) => {
      const given = raw as { preset?: unknown; ms?: unknown; years?: unknown } | null | undefined;
      const longer = given?.preset === 'card' && given.ms === undefined && given.years === undefined;
      return longer ? { ...given, ms: CARD_MS } : raw;
    },
    animation(keysOf(pointPresets), 'pop', 500),
  ),
  exit: animation(keysOf(pointPresets), 'fade', 400),
  ambient: z.enum(['none', 'pulse']).default('none').describe('Loops while the point is visible.'),
});

const edge = z.strictObject({
  id,
  from: z.string().describe('Point id.'),
  to: z.string().describe('Point id.'),
  ...lifetime,
  label: z.string().optional().describe('Listed under Connections in the detail panel of both points.'),
  description: z.string().optional().describe('Shown under this connection in the detail panel.'),
  source: z
    .string()
    .optional()
    .describe('A URL or citation for the connection. Shown as a link only when it starts with https://.'),
  visibility: z
    .enum(['always', 'focus'])
    .default('always')
    .describe('"focus" draws the line only while the `to` point is arriving during play.'),
  color: color.default(DEFAULT_COLOR),
  width: z.number().positive().default(2.5).describe('Screen pixels.'),
  dashed: z.boolean().default(false),
  arrow: z.boolean().default(false),
  curve: z
    .number()
    .min(-1)
    .max(1)
    .default(0.2)
    .describe('Bend as a fraction of length. 0 is straight; sign picks the side.'),
  enter: animation(keysOf(edgePresets), 'draw', 900),
  exit: animation(keysOf(edgePresets), 'fade', 400),
  ambient: z.enum(['none', 'flow']).default('none').describe('"flow" moves dashes from `from` to `to`.'),
});

const place = z.strictObject({
  id,
  label: z.string().min(1),
  at: position.describe('Where the place dot goes.'),
  color: color.optional().describe('The dot, and headings of groups without their own color.'),
  column: z
    .strictObject({
      side: z.enum(['left', 'right', 'below']).default('right').describe('Which side of the dot the names go.'),
      at: position
        .optional()
        .describe('Where the first name goes, in the same space as positions. Omit to center the names on the dot.'),
    })
    .prefault({})
    .describe('How the names of points in this place are laid out.'),
  groups: z
    .array(
      z.strictObject({
        id: id.describe('Unique within the place.'),
        label: z.string().min(1).describe('Heading shown above the names in this group.'),
        color: color.optional(),
        at: position
          .optional()
          .describe('Starts a new column here, on the same side of the dot. The groups after this one follow in it.'),
      }),
    )
    .default([])
    .describe('Headings in the column, in this order. Points name one with `group`; ungrouped points come first.'),
});

const transitionPresets = ['step', 'crossfade'] as const;

const keyframe = z.strictObject({
  date: date.describe('The territory takes this shape from the beginning of this date.'),
  geometry: z
    .string()
    .regex(/^geometry\/[^/]+\.geojson$/, 'geometry is a path like "geometry/rome-100.geojson"')
    .describe('Created by `pnpm territory import`. Coordinates use the same space as point positions.'),
  color: color.optional().describe('Overrides the territory color from this keyframe until one that sets another.'),
  transition: z
    .strictObject({ preset: z.enum(transitionPresets), ...timing })
    .refine(oneClock, oneClockMessage)
    .transform((a) => (a.ms === undefined && a.years === undefined ? { ...a, ms: 800 } : a))
    .prefault({ preset: 'crossfade' }),
});

const territory = z.strictObject({
  id,
  label: z.string().min(1),
  color,
  opacity: z.number().min(0).max(1).default(0.45),
  keyframes: z.array(keyframe).min(1).describe('In date order. Each shape lasts until the next keyframe.'),
  end: lifetime.end,
  exit: animation(['none', 'fade'] as unknown as ['none' | 'fade'], 'fade', 800),
});

const background = z.strictObject({
  image: z.string().regex(/^assets\//, 'image is a path starting with "assets/"'),
  width: z.int().positive().describe('Pixel width of the image file.'),
  height: z.int().positive().describe('Pixel height of the image file.'),
  projection: z.discriminatedUnion('type', [
    z.strictObject({
      type: z
        .literal('equirectangular')
        .describe('Positions are [longitude, latitude]. The default choice for real places.'),
      west: z.number().min(-180).max(180),
      south: z.number().min(-90).max(90),
      east: z.number().min(-180).max(180),
      north: z.number().min(-90).max(90),
      standardParallel: z
        .number()
        .min(0)
        .lt(90)
        .optional()
        .describe(
          "Degrees of latitude. Declares that the image's horizontal scale was multiplied by cos(standardParallel), so a map drawn at 38 degrees is narrower than the bounds suggest.",
        ),
    }),
    z.strictObject({
      type: z
        .literal('image')
        .describe('Any picture. Positions are [x, y] fractions, (0,0) top left to (1,1) bottom right.'),
    }),
  ]),
  credit: z.string().optional(),
});

const theme = z
  .strictObject({
    colors: z
      .strictObject({
        page: color.optional().describe('Page background.'),
        ink: color.optional().describe('Main text.'),
        muted: color.optional().describe('Secondary text.'),
        rule: color.optional().describe('Lines and borders.'),
        accent: color.optional().describe('Highlights and selection.'),
        stage: color.optional().describe('Behind the map image.'),
        panel: color.optional().describe('Background of the detail panel. Follows page when not set.'),
      })
      .optional()
      .describe('Player colors, each a 6-digit hex.'),
    fonts: z
      .strictObject({
        body: z.string().optional().describe('CSS font-family for text.'),
        display: z.string().optional().describe('CSS font-family for titles and labels.'),
      })
      .optional()
      .describe('CSS font-family stacks.'),
    fontFiles: z
      .array(
        z.strictObject({
          family: z.string().min(1).describe('The font-family name to use in fonts.body or fonts.display.'),
          src: z
            .string()
            .regex(/^assets\//, 'src is a path starting with "assets/"')
            .describe('Path to the font file, starting with "assets/".'),
          weight: z
            .string()
            .regex(/^(normal|bold|\d{3}( \d{3})?)$/, 'weight is "normal", "bold", "400", or a range like "400 700"')
            .optional()
            .describe('CSS font-weight, such as "400" or "400 700".'),
          style: z.enum(['normal', 'italic']).optional().describe('CSS font-style.'),
        }),
      )
      .optional()
      .describe('Font files in the map folder, loaded for use in fonts.body and fonts.display.'),
  })
  .describe('Overrides the player colors and fonts for this map. Omit it for the default look.');

const chapter = z.strictObject({
  id,
  title: z.string().min(1).describe('Shown above the timeline while the chapter lasts.'),
  start: date.describe('The chapter runs from the beginning of this date until the next chapter starts.'),
  text: z.string().describe('A sentence or two shown under the title.'),
});

const pace = z
  .strictObject({
    arrivalsPerSecond: z
      .number()
      .positive()
      .describe('How many points may arrive per second of playback before it slows down.'),
    minYearsPerSecond: z
      .number()
      .min(0.01, 'minYearsPerSecond must be at least 0.01 years per second, or playback would take forever')
      .describe('The slowest playback may go, however busy the years. At least 0.01.'),
    pauseMs: z.number().min(0).default(3000).describe('How long playback pauses at the start of each chapter.'),
  })
  .describe(
    'Slows playback where arrivals bunch up: speed is arrivalsPerSecond spread over the arrivals within a year either side, between minYearsPerSecond and yearsPerSecond. Omit for a constant speed.',
  );

const mapObject = z.strictObject({
  $schema: z.string().optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  background,
  theme: theme.optional(),
  timeline: z.strictObject({
    start: date,
    end: date,
    yearsPerSecond: z
      .number()
      .positive()
      .default(10)
      .describe('Playback speed. With pace, the fastest speed, used where nothing arrives.'),
    chapters: z
      .array(chapter)
      .default([])
      .describe(
        'Sections of the story, in date order. Playback pauses at each one (for pace.pauseMs, 3 seconds by default) to show its text.',
      ),
    pace: pace.optional(),
  }),
  panel: z
    .strictObject({
      incoming: z
        .string()
        .optional()
        .describe(
          'Heading for connections that end at the selected point. Setting this or outgoing splits Connections.',
        ),
      outgoing: z
        .string()
        .optional()
        .describe(
          'Heading for connections that start at the selected point. Setting this or incoming splits Connections.',
        ),
      milestones: z.string().optional().describe('Heading for the milestones list in the detail panel.'),
    })
    .optional()
    .describe('Section headings for the detail panel. Omit for a single Connections list.'),
  clearAfter: z
    .number()
    .positive()
    .optional()
    .describe(
      'Years without news after which a point leaves the map, counted from its start or its latest milestone so far. A later milestone brings it back, and so does selecting a point it is connected to. Adds a "See all" button that shows every point at once. Omit to keep points until they end.',
    ),
  places: z
    .array(place)
    .default([])
    .describe('Cities or areas whose points are listed as a column of names beside one dot.'),
  points: z.array(point).default([]),
  edges: z.array(edge).default([]),
  territories: z.array(territory).default([]),
});

type Point = z.output<typeof point>;

// A point in a place may leave out `at`; it takes the place's, so every parsed point has a position.
export const mapSchema = mapObject.transform((map, ctx) => {
  const placeAt = new Map(map.places.map((place) => [place.id, place.at]));
  let ok = true;
  const points = map.points.map((point, i) => {
    const fromPlace = point.place === undefined ? undefined : placeAt.get(point.place);
    if (point.place !== undefined && !fromPlace) {
      ok = false;
      const ids = [...placeAt.keys()].join(', ');
      ctx.addIssue({
        code: 'custom',
        path: ['points', i, 'place'],
        message: `There is no place with id "${point.place}". Place ids: ${ids || '(none)'}`,
      });
    } else if (!point.at && !fromPlace) {
      ok = false;
      ctx.addIssue({ code: 'custom', path: ['points', i, 'at'], message: 'Give the point a position or a place.' });
    }
    return { ...point, at: (point.at ?? fromPlace) as Position };
  });
  return ok ? { ...map, points: points as (Omit<Point, 'at'> & { at: Position })[] } : z.NEVER;
});

export type DiachronicMap = z.output<typeof mapSchema>;
export type MapPoint = DiachronicMap['points'][number];
export type MapEdge = DiachronicMap['edges'][number];
export type Place = DiachronicMap['places'][number];
export type Chapter = DiachronicMap['timeline']['chapters'][number];
export type Territory = DiachronicMap['territories'][number];
export type Background = DiachronicMap['background'];
export type Media = MapPoint['media'][number];
export type Position = [number, number];

export function mapJsonSchema() {
  return z.toJSONSchema(mapSchema, { io: 'input' });
}
