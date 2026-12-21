# Places, Arrival Cards, Focus and Chapters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the optional builder features that the hip hop map needs. Existing maps keep their current look and
behavior.

**Architecture:** Every feature is an optional field in `src/core/schema.ts`. Timing stays in pure core functions:
`sceneAt`, plus the new `chapterAt` and the stepping functions in `pace.ts`. The player only draws what they return.
Column layout and selection focus are also pure core functions, so they can be unit tested. A new
`maps/places-demo` shows every new feature. `feature-demo` and `roman-expansion` stay untouched, because the spec
requires existing maps to look exactly as before.

**Tech Stack:** TypeScript (Node type stripping, so no enums or parameter properties), Zod 4, React 19 with SVG,
Vite 8, Vitest 5, Playwright, Biome, pnpm.

**Spec:** `/Users/mattconrad/Code/hip-hop-map/docs/superpowers/specs/2026-12-20-hip-hop-map-design.md`. This plan
covers its section "Changes the builder needs". Read the builder's `CLAUDE.md` before starting.

## Global Constraints

- Every new field is optional. A map that doesn't use it must parse, render and animate exactly as now. Run
  `pnpm frames --map roman-expansion --count 3` before Task 1 and after the last task, and compare the PNGs.
- `sceneAt(map, time, playbackSpeed)` stays a pure function of its arguments. The player starts no animation of its
  own beyond the existing CSS `pulse` and `flow` loops.
- Go through `startOf` and `endOf` for dates. Never do arithmetic on `year`.
- Imports include the file extension.
- Every new schema field gets a `.describe()`. Run `pnpm schema` after any schema change and commit
  `map.schema.json` with it.
- Mention each new field in `.claude/skills/author-map/SKILL.md` where authors need advice.
- Work on branch `places-and-chapters`, not on `main`. Pushing and opening pull requests wait for Matt.
- `pnpm check` runs on every commit through the hook, so it must pass.
- Matt's tracker reads `docs/plan.md` in this exact format: `## M1: Name`, then
  `- [ ] M1-02: Short title (needs M1-01)`. Tick a task in the same commit that finishes it.

## Review Focus

1. **Seeking or scrubbing during a chapter pause.** The pause is cancelled, and playback resumes from the new time.
   It must not jump back to the chapter start. Covered by `pace.test.ts` "seeking clears a pause" in Task 8.
2. **Selecting an artist whose connections haven't appeared yet.** Lines to points that are not in the scene are not
   drawn, and their panel buttons stay disabled. Covered by `focus.test.ts` "ignores edges to points not on the map"
   in Task 6.
3. **Mistyped references.** These are validation errors, not blank screens: an unknown `place`, a `group` the place
   doesn't declare, an unknown `parent`, a milestone of a milestone, or a point with neither `at` nor `place`.
   Covered by validator tests in Tasks 4 and 6.
4. **A timeline with no arrivals, or all of them in one year.** Pace stays finite and positive, and `playLength`
   returns a number. Covered by `pace.test.ts` "has a floor" in Task 8.
5. **Switching between phone and computer widths with a place selected.** Nothing crashes, and the selection survives
   or closes cleanly. Covered by the smoke step "compact places open a list on a phone" in Task 9.

---

### Task 0: Branch, install, plan file

**Files:**

- Create: `docs/plan.md`

- [ ] **Step 1:** Run `git switch -c places-and-chapters`, then `df -h /`, then
      `pnpm install && pnpm exec playwright install chromium`. Expect about 400 MB of downloads in total.
- [ ] **Step 2:** Run `pnpm check && pnpm smoke`. Expect every line to start with `ok`, which gives a baseline.
      Then run `pnpm frames --map roman-expansion --count 3` and keep the PNGs from `.frames/` for later comparison.
- [ ] **Step 3:** Create `docs/plan.md`. It needs `## M1: First version`, with one ticked task per feature commit
      in `git log`, starting at `a4e50ec` and running through `b0712ee`. Then add `## M2: Features for the hip hop
  map`, with one unticked task per task below:

  ```
  - [ ] M2-01: Maps from another folder
  - [ ] M2-02: Per-map themes
  - [ ] M2-03: Connection details and panel sections
  - [ ] M2-04: Places with columns of names (needs M2-01)
  - [ ] M2-05: Arrival cards and arrival lines (needs M2-04)
  - [ ] M2-06: Selection focus and milestones (needs M2-04)
  - [ ] M2-07: Dimming
  - [ ] M2-08: Chapters and variable pace
  - [ ] M2-09: Phone layout (needs M2-04, M2-06)
  - [ ] M2-10: Document the new features (needs M2-09)
  ```
- [ ] **Step 4:** Commit `docs/plan.md` with the message "Add the project plan".

### Task 1: Maps from another folder (M2-01)

**Files:**

- Modify: `scripts/lib.ts`, `vite.config.ts`, `src/player/loadMap.ts`, `scripts/smoke.ts`, `CLAUDE.md`

**Interfaces:**

- Produces: the environment variable `DIACHRONIC_MAPS`, an absolute path to a folder of map folders, defaulting to
  `<builder>/maps`. Every command honors it: `dev`, `build`, `validate`, `frames` and `smoke`. `pnpm build` also
  honors `DIACHRONIC_OUT`, the output folder, defaulting to `dist`. The `hip-hop-map` plan relies on both.

- [ ] **Step 1:** In `scripts/lib.ts`, set `MAPS = process.env.DIACHRONIC_MAPS ? resolve(process.env.DIACHRONIC_MAPS)
  : join(ROOT, 'maps')`.
- [ ] **Step 2:** In `vite.config.ts`, alias `/@maps` to the same folder, and add it to `server.fs.allow` along with
      the root. Set `build.outDir` from `DIACHRONIC_OUT`.
- [ ] **Step 3:** In `loadMap.ts`, change both globs to `/@maps/*/...`. Change the `files[...]` lookup key and the
      `split('/')[2]` name extraction to match the new prefix. Use `pnpm dev` to check that the keys Vite returns for
      an aliased glob really start with `/@maps/`.
- [ ] **Step 4:** In `smoke.ts`, run the feature-specific steps only when their map is present. Look for
      `mapNames().includes('feature-demo')`, and for `places-demo` later. "The index lists every map" and "every map
      renders" always run.
- [ ] **Step 5:** Verify. Copy `maps/feature-demo` to a scratch folder `S`, then run:

  ```
  DIACHRONIC_MAPS=S pnpm validate
  DIACHRONIC_MAPS=S pnpm frames --map feature-demo --count 1
  DIACHRONIC_MAPS=S DIACHRONIC_OUT=S-out pnpm build && ls S-out
  DIACHRONIC_MAPS=S pnpm smoke
  ```

  Expect `ok maps/feature-demo`, a PNG, a built site, and smoke `ok` lines. Then run plain `pnpm check && pnpm smoke`
  and expect it unchanged.
- [ ] **Step 6:** Document both variables in the `CLAUDE.md` commands section. Tick M2-01 and commit with the
      message "Serve maps from any folder".

### Task 2: Per-map themes (M2-02)

**Files:**

- Modify: `src/core/schema.ts`, `src/player/Player.tsx`, `src/player/styles.css`, `src/core/validate.ts`
- Test: `src/core/validate.test.ts`
- Create: `maps/places-demo/` with `map.json` and `assets/` (copy `island.svg` from `feature-demo`)

**Interfaces:**

- Produces: `map.theme`, optional, with the shape below. Every color uses the existing `color` regex.

  ```
  {
    colors?: { page?, ink?, muted?, rule?, accent?, stage?, panel? },
    fonts?: { body?: string, display?: string },
    fontFiles?: { family: string, src: "assets/...", weight?: string, style?: "normal" | "italic" }[]
  }
  ```

  The type is `Theme = DiachronicMap['theme']`.
- Produces `background.projection.standardParallel?: number`, in degrees, for `equirectangular` only. It declares
  that the image's horizontal scale was multiplied by `cos(standardParallel)`. `toPixels` needs no change, since it
  already scales each axis from the bounds. The proportion check in `checkBackground` multiplies the expected ratio
  by `cos(standardParallel)`. The hip hop map uses 38.

- [ ] **Step 1:** Write the failing test `validate.test.ts` "reports a theme font file that is missing". Use
      `fixtureMap({ theme: { fontFiles: [{ family: 'X', src: 'assets/x.woff2' }] } })` with a `files.exists` that
      returns false. Expect one error at path `theme.fontFiles[0].src`.
      Also write "accepts a background narrowed by its standard parallel". An equirectangular background of 59° × 26°
      with `standardParallel: 38`, at width `round(59 * cos(38°) * 20)` and height `26 * 20`, gives no proportion
      warning. Without `standardParallel` it gives the existing warning.
- [ ] **Step 2:** Run `pnpm test`. Expect it to fail on the unknown keys `theme` and `standardParallel`.
- [ ] **Step 3:** Add `theme` and `standardParallel` to the schema. Add the font-file check to `checkMap` using the
      existing `checkFile`, and adjust the proportion check.
- [ ] **Step 4:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 5:** In `Player.tsx`, set CSS variables on `.player` from the theme:

  | Theme field     | CSS variable |
  | --------------- | ------------ |
  | `page`          | `--paper`    |
  | `ink`           | `--ink`      |
  | `muted`         | `--muted`    |
  | `rule`          | `--rule`     |
  | `accent`        | `--accent`   |
  | `stage`         | `--stage`    |
  | `panel`         | `--panel`    |
  | `fonts.body`    | `--sans`     |
  | `fonts.display` | `--serif`    |

  Inject one `@font-face` rule per `fontFiles` entry, using `url(src)` resolved through `loaded.url`. Add `--stage`
  (default `#d9d2c3`) and `--panel` (default `var(--paper)`) to `:root`. Replace the literal `.stage` background and
  the panel background with them.
- [ ] **Step 6:** Create `places-demo` with the `image` projection on `assets/island.svg`, a dark theme, a timeline
      from 1970 to 2000, and two plain points. Run `pnpm validate places-demo && pnpm frames --map places-demo --count 1`
      and look at the PNG: the background and text should be dark.
- [ ] **Step 7:** Run `pnpm schema`, then compare roman-expansion frames against Task 0's. Expect them identical.
      Tick M2-02 and commit with the message "Add per-map themes".

### Task 3: Connection details and panel sections (M2-03)

**Files:**

- Modify: `src/core/schema.ts`, `src/player/DetailPanel.tsx`, `src/player/styles.css`
- Create: `src/player/paragraphs.ts`, `src/player/paragraphs.test.ts`

**Interfaces:**

- Produces:
  - Each edge gets `description?: string` and `source?: string` (a URL or citation).
  - The map gets `panel?: { incoming?: string, outgoing?: string, milestones?: string }`. These are section
    headings. When `incoming` or `outgoing` is set, Connections splits into two lists with those headings: incoming
    lists edges whose `to` is the point, and outgoing lists edges whose `from` is the point. Without them,
    Connections shows exactly as now.
  - `paragraphs(text: string): { kind: 'heading' | 'text'; text: string }[]` in `paragraphs.ts`.

- [ ] **Step 1:** Write the failing tests in `paragraphs.test.ts`:
  - `paragraphs('Intro\n\n## Early life\n\nBorn in Harlem.')` returns `[{kind:'text',text:'Intro'},
    {kind:'heading',text:'Early life'}, {kind:'text',text:'Born in Harlem.'}]`.
  - `paragraphs('No headings')` returns one text block.
  - A line `##` with no text is treated as text.
- [ ] **Step 2:** Run `pnpm test`. Expect it to fail because the module is missing.
- [ ] **Step 3:** Implement `paragraphs`. Split on blank lines as `DetailPanel` does now. A block starting with `## `
      becomes a heading.
- [ ] **Step 4:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 5:** In `DetailPanel`, render the description through `paragraphs`, with headings as `h3`. Under each
      connection, show `description` and then `source`. The source is a link when it starts with `https://`, otherwise
      plain text. Add these two fields to the schema.
- [ ] **Step 6:** Add to `places-demo` an edge with a description and source, `panel: { incoming: 'Shaped by',
  outgoing: 'Shaped' }`, and a description containing `## Roots`. Run `pnpm frames --map places-demo --at 1990
  --select <point>` and check that the panel shows both lists, the heading and the link.
- [ ] **Step 7:** Run `pnpm schema`. Tick M2-03 and commit with the message "Add connection details and panel
      sections".

### Task 4: Places with columns of names (M2-04)

**Files:**

- Modify: `src/core/schema.ts`, `src/core/validate.ts`, `src/core/index.ts`, `src/player/MapView.tsx`,
  `src/player/Player.tsx`, `src/player/styles.css`
- Create: `src/core/places.ts`
- Test: `src/core/places.test.ts`, `src/core/validate.test.ts`

**Interfaces:**

- Produces, in the schema:
  - `map.places`, an array of places, defaulting to `[]`:

    ```
    {
      id, label, at: Position, color?,
      column: { side: 'left' | 'right' | 'below' = 'right', at?: Position },
      groups: { id, label, color? }[] = []
    }
    ```

    `column.at` is where the first row goes. Without it, rows stack beside the dot, centered on it.
  - Points get `place?: string`, `group?: string` and `marker: 'dot' | 'star' = 'dot'`. `at` becomes optional in
    the input. The `mapSchema` transform fills a missing `at` from the place, so `MapPoint.at` stays a required
    `Position` in the output.
- Produces, in `places.ts`:

  ```ts
  export interface PlaceRow { kind: 'heading' | 'point'; id: string; label: string; color: string }
  export function placeRows(map: DiachronicMap, visible: ReadonlySet<string>): Map<string, PlaceRow[]>
  ```

  The result is keyed by place id. Rows come in this order:
  - first the visible ungrouped points
  - then, for each group in declared order that has any visible point, a heading followed by its visible points
  - within each list, points by `startOf(start)`, then by declared order

  A place with no visible points is absent. `color` is the point's color, or the group color for a heading, falling
  back to the place color and then `#7a1f1f`.
- Produces, in the player: `rowPositions(rows, anchor, side, rowHeight = 14, headingGap = 5): Map<string, Position>`
  in `MapView.tsx`. These are screen positions. Edges between points that have a place use the inner end of the row
  as their endpoint.

- [ ] **Step 1:** Write the failing tests in `places.test.ts`:
  - "orders ungrouped first, then groups in declared order"
  - "sorts points in a group by start"
  - "omits groups and places with nothing visible"
  - "colors a heading by its group, then by the place"
- [ ] **Step 2:** Write the failing validator tests:
  - unknown `place` is an error at `points[i].place`
  - `group` not declared by the place is an error at `points[i].group`
  - a `group` without a `place` is an error
  - a point with neither `at` nor `place` is an error at `points[i].at`
  - place ids clash with point ids, through the existing `checkIds`, which now includes `places`

  The missing-`at` case is reported by the schema transform through `ctx.addIssue`, so it reaches `parseMap`.
- [ ] **Step 3:** Run `pnpm test`. Expect the new tests to fail.
- [ ] **Step 4:** Implement the schema, `placeRows` and the validation. Export `places.ts` from `index.ts`.
- [ ] **Step 5:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 6:** Render places in `MapView`:
  - One dot per place with visible points, radius 4.5, in the place color.
  - A point with a place doesn't draw a marker at `at`. It draws a `g.name[data-id]` row: text, plus a star glyph
    first when `marker` is `star`, with role `button` and the same click and keyboard handling as `Marker`.
  - A leader line `path.lead` runs from the place dot to each row's inner end, at opacity 0.4.
  - Group headings are `text.area`, in uppercase.
  - Rows take the point's `visual.opacity` and `scale`, so `pop` still works.
  - Points without a place render exactly as now.

  A `star` marker on a point without a place draws a 5-point star of the same radius instead of the circle.
- [ ] **Step 7:** In `places-demo`, add:
  - a place `city` with `column.at` set, `side: 'right'` and two groups holding 6 points
  - a place `town` with no column and 2 points
  - one `star` event
  - an edge between two column points

  Run `pnpm frames --map places-demo --at 1999` and look at the result. The names should be in order, the headings
  above their groups, leader lines reaching each name, and the edge joining the name ends.
- [ ] **Step 8:** Run `pnpm schema` and compare roman-expansion frames against Task 0's. Tick M2-04 and commit with
      the message "Add places with columns of names".

### Task 5: Arrival cards and arrival lines (M2-05)

**Files:**

- Modify: `src/core/presets.ts`, `src/core/schema.ts`, `src/core/scene.ts`, `src/player/MapView.tsx`,
  `src/player/styles.css`
- Test: `src/core/scene.test.ts`

**Interfaces:**

- Produces, in `presets.ts`:
  - `PointVisual` gains `card: number`, from 0 to 1. Every existing preset returns `card: 0`.
  - New point preset `card`: `(p) => ({ opacity: Math.min(1, p * 10), scale: 1, card: p < 0.8 ? Math.min(1, p / 0.08)
    : (1 - p) / 0.2 })`.
- Produces, in the schema:
  - Points get `card?: string[]`, at most 2 lines.
  - Points whose enter preset is `card` default to `ms: 3500`. Implement this in the point schema transform, since
    `animation()` takes one default.
  - Edges get `visibility: 'always' | 'focus' = 'always'`.
- Produces, in `sceneAt`: a `focus` edge appears only while its `to` point's enter animation is in progress and
  `playbackSpeed > 0`. Its visual is `{ drawn: Math.min(1, p / 0.4), opacity: p < 0.8 ? 1 : (1 - p) / 0.2 }`, where
  `p` is the `to` point's raw enter progress. Otherwise the edge is absent from the scene. Task 6 adds the
  selected-edge case in the player.

- [ ] **Step 1:** Write the failing tests in `scene.test.ts`:
  - "a focus edge is absent when paused"
  - "a focus edge draws in while its target arrives during play, and leaves when the arrival ends"

    Use a target with `enter: { preset: 'card', ms: 1000 }` at speed 10. Check that `drawn` is about 0.5 at 0.2
    years after the start, and that the edge is absent at 1.1 years.
  - "the card preset rises, holds and shrinks": check that `card` is 1 at p 0.5 and 0.5 at p 0.9.
  - "existing presets report card 0"
- [ ] **Step 2:** Run `pnpm test`. Expect the new tests to fail.
- [ ] **Step 3:** Implement the preset, the schema fields and the `sceneAt` change.
- [ ] **Step 4:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 5:** In `MapView`, draw a card while `visual.card > 0`. It is a group scaled by `card` around the
      point's anchor, containing a 225×70 rounded rect, the first image media cropped square at 54 pixels, the label in
      bold, and the `card` lines.
  - For right-side columns, the card's right edge sits 20 pixels left of the row.
  - For left-side columns, the card's left edge sits 20 pixels right of the row.
  - Otherwise, the card sits centered 90 pixels above the anchor.

  Cards draw above everything else.
- [ ] **Step 6:** In `places-demo`, give three column points `enter: { preset: 'card' }`, `card` lines and a
      `focus` edge each. Paused frames can't show a card, so check with `pnpm dev`: play through 1980 and watch a card
      pop, its line draw, and both leave. Add a smoke step "an arrival card shows while playing" that waits for a
      `.card` element to exist during play.
- [ ] **Step 7:** Run `pnpm schema`. Tick M2-05 and commit with the message "Add arrival cards and arrival lines".

### Task 6: Selection focus and milestones (M2-06)

**Files:**

- Modify: `src/core/schema.ts`, `src/core/validate.ts`, `src/core/index.ts`, `src/player/Player.tsx`,
  `src/player/MapView.tsx`, `src/player/DetailPanel.tsx`, `src/player/Timeline.tsx`, `src/player/styles.css`
- Create: `src/core/focus.ts`
- Test: `src/core/focus.test.ts`, `src/core/validate.test.ts`

**Interfaces:**

- Produces, in the schema: points get `parent?: string`, the id of another point. A point with a parent is a
  milestone.
- Produces, in `focus.ts`:

  ```ts
  export interface Focus { related: Set<string>; edges: MapEdge[]; milestones: MapPoint[] }
  export function focusOf(map: DiachronicMap, scene: Scene, selectedId: string | null): Focus | null
  ```

  It returns null when nothing is selected.
  - `edges`: every edge touching the selected point whose other end is in `scene.points` and not a milestone. This
    includes `focus` edges.
  - `related`: the selected id, the other end of each of those edges, and the selected point's milestones.
  - `milestones`: points whose `parent` is the selected id and which are in the scene.

- [ ] **Step 1:** Write the failing tests in `focus.test.ts`:
  - "returns null with nothing selected"
  - "collects edges in both directions"
  - "ignores edges to points not on the map": the other end starts after `time`
  - "includes only milestones of the selected point"
- [ ] **Step 2:** Write the failing validator tests:
  - unknown `parent` is an error at `points[i].parent`
  - a parent that itself has a parent is an error
  - an edge to or from a milestone is an error
- [ ] **Step 3:** Run `pnpm test`. Expect the new tests to fail.
- [ ] **Step 4:** Implement the schema field, `focusOf` and the validation. Export `focus.ts` from `index.ts`.
- [ ] **Step 5:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 6:** Update the player:
  - In `Player`, compute `focusOf` with `useMemo`.
  - Milestones never render unless they are in `focus.milestones`. They are filtered out of the `scene.points`
    passed to `MapView`, and out of the Timeline marks.
  - A focus milestone whose place equals its parent's place is not drawn, and only listed.
  - A focus milestone elsewhere is drawn as a small marker (radius 4) with its label beside its place dot or `at`.
  - Focus edges that are not in the scene draw settled, with `drawn: 1` and `opacity: 1`.
  - Every point, row, place dot and edge whose id is not in `related` gets class `faded`, at opacity 0.22. Leader
    lines of unrelated rows get opacity 0.08.
- [ ] **Step 7:** In `DetailPanel`, add a section headed `panel.milestones ?? 'Milestones'` listing every milestone
      of the point in date order, not only visible ones. Each shows `formatDate(start)`, then the label, then the
      description.
- [ ] **Step 8:** In `places-demo`, add two milestones for one column point: one in its own place and one in `town`.
      Run `pnpm frames --map places-demo --at 1999 --select <id>`. Unrelated items should be faded, edges solid and
      dashed as authored, the `town` milestone drawn, and the home milestone only in the panel. Extend the smoke test
      with "selecting fades unrelated items": after a click, at least one `.faded` element exists, and none remain after
      Escape.
- [ ] **Step 9:** Run `pnpm schema`. Tick M2-06 and commit with the message "Add selection focus and milestones".

### Task 7: Dimming (M2-07)

**Files:**

- Modify: `src/core/schema.ts`, `src/core/scene.ts`, `src/core/validate.ts`, `src/player/MapView.tsx`,
  `src/player/DetailPanel.tsx`, `src/player/styles.css`
- Test: `src/core/scene.test.ts`, `src/core/validate.test.ts`

**Interfaces:**

- Produces:
  - Points get `dim?: { from: date, reason: string }`.
  - Each entry in `Scene.points` gains `dimmed: boolean`, which is true when `time >= startOf(point.dim.from)`.
  - The player gives dimmed items class `dimmed`, at opacity 0.45, combined with `faded` by multiplying.
  - The panel shows `Less active since {formatDate(from)}: {reason}` under the span.

- [ ] **Step 1:** Write the failing tests:
  - scene "dims from the start of dim.from"
  - validator: "warns when dim.from is before start" and "errors when dim.from is after end"
- [ ] **Step 2:** Run `pnpm test`. Expect the new tests to fail.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 5:** Add `dim` to one `places-demo` point. Run frames before and after its date and look at both.
      Run `pnpm schema`, tick M2-07 and commit with the message "Add dimming".

### Task 8: Chapters and variable pace (M2-08)

**Files:**

- Modify: `src/core/schema.ts`, `src/core/validate.ts`, `src/core/index.ts`, `src/player/usePlayback.ts`,
  `src/player/Player.tsx`, `src/player/Timeline.tsx`, `src/player/styles.css`, `docs/design.md`
- Create: `src/core/pace.ts`, `src/player/ChapterStrip.tsx`
- Test: `src/core/pace.test.ts`, `src/core/validate.test.ts`

**Interfaces:**

- Produces, in the schema:
  - `timeline.chapters`, an array of `{ id, title, start: date, text }`, defaulting to `[]`, in date order.
  - Export `type Chapter = DiachronicMap['timeline']['chapters'][number]` from `schema.ts`.
  - `timeline.pace`, optional: `{ arrivalsPerSecond: number > 0, minYearsPerSecond: number > 0, pauseMs: number >= 0
    = 3000 }`.
- Produces, in `pace.ts`:

  ```ts
  export function chapterAt(map: DiachronicMap, time: number): Chapter | null
  export function speedAt(map: DiachronicMap, time: number): number   // years per second
  export interface PlaybackState { time: number; pauseLeft: number }  // pauseLeft in seconds
  export function step(map: DiachronicMap, state: PlaybackState, seconds: number, end: number): PlaybackState
  export function playLength(map: DiachronicMap): number               // seconds from start to end
  ```

  - `chapterAt` returns the last chapter whose start is at or before `time`.
  - `speedAt` returns `yearsPerSecond` without `pace`. With it, let `n` be the number of points that are not
    milestones and whose `startOf(start)` falls within `[time - 1, time + 1)`. Then
    `speedAt = clamp(arrivalsPerSecond * 2 / n, minYearsPerSecond, yearsPerSecond)`. When `n` is 0, it is
    `yearsPerSecond`.
  - `step` runs down `pauseLeft` first. It then advances by `speedAt` in sub-steps of at most 0.02 seconds. When it
    crosses a chapter start, it stops there and sets `pauseLeft = pauseMs / 1000`. It never passes `end`.
  - `playLength` integrates the same rule with 0.02-second steps and adds the pauses.
  - The player passes `speedAt(map, time)` to `sceneAt` as `playbackSpeed` while playing. It keeps doing so during
    a pause, so that items starting at a chapter start begin their animation once the pause ends.

- [ ] **Step 1:** Write the failing tests in `pace.test.ts`:
  - "chapterAt is null before the first chapter and the latest one after"
  - "speedAt is yearsPerSecond without pace"
  - "speedAt slows where arrivals bunch up": 10 points in one year, `arrivalsPerSecond` 1, `yearsPerSecond` 10.
    Expect 0.2 at that year.
  - "has a floor": 1000 points in one year. Expect `minYearsPerSecond`, and `playLength` finite.
  - "step stops at a chapter start and pauses"
  - "seeking clears a pause": the player seeks by replacing the state with `{ time: t, pauseLeft: 0 }`, so a later
    `step` from `t` advances immediately
  - "playLength adds pauses": without pace, with 2 chapters and `pauseMs` 3000, it is span / `yearsPerSecond` + 6
- [ ] **Step 2:** Write the failing validator tests: chapters out of date order is an error, and a chapter outside
      the timeline is a warning.
- [ ] **Step 3:** Run `pnpm test`. Expect the new tests to fail.
- [ ] **Step 4:** Implement `pace.ts`, the schema fields and the validation. Export them from `index.ts`.
- [ ] **Step 5:** Run `pnpm test`. Expect it to pass.
- [ ] **Step 6:** Update the player:
  - Rewrite `usePlayback` to hold a `PlaybackState` and call `step` each frame. Keep the 0.1-second cap per frame
    and the `t` URL parameter at rest. `seek` resets `pauseLeft` to 0.
  - `ChapterStrip` sits below the stage and above the timeline, only when there are chapters. It shows the current
    chapter's title and text, with "Previous chapter" and "Next chapter" buttons that seek to chapter starts.
  - `Timeline` draws chapter ticks.
- [ ] **Step 7:** Add three chapters and a `pace` to `places-demo`. In `pnpm dev`, check that play pauses at each
      chapter and slows through the busy years. Extend the smoke test with "next chapter moves to the chapter start":
      after clicking, the date output shows the chapter's year.
- [ ] **Step 8:** Remove "Variable playback speed" from "Left for v2" in `docs/design.md`, and add a row saying that
      pace is derived from arrival density with chapter pauses, and why. Run `pnpm schema`, tick M2-08 and commit with
      the message "Add chapters and variable pace".

### Task 9: Phone layout (M2-09)

**Files:**

- Modify: `src/player/MapView.tsx`, `src/player/Player.tsx`, `src/player/DetailPanel.tsx`,
  `src/player/styles.css`, `scripts/frames.ts`, `scripts/smoke.ts`
- Create: `src/player/PlacePanel.tsx`

**Interfaces:**

- Produces:
  - Compact mode applies when the map's width is under 640 CSS pixels, measured from the `size` already tracked in
    `MapView`.
  - In compact mode, each place with visible points is a circle with radius `8 + 4 * sqrt(n)` and its count. Columns,
    rows and leader lines are hidden, and so are arrival cards; arrivals pop the circle instead.
  - Tapping a circle selects the place's id. The panel then lists the place's visible points as buttons, grouped
    under the group labels, and each button selects that point.
  - Below 640 pixels of window width, the panel is a bottom sheet with a maximum height of 60vh. The timeline and
    chapter buttons are at least 44 pixels tall.
  - `PlacePanel({ place, rows, onSelect })` uses the same `aside.panel` styling as `DetailPanel`. It shows when
    `selectedId` is a place id. `?select=` and `frames --select` accept place ids as well as point ids.
  - `pnpm frames` gains `--size WxH`, defaulting to `1400x900`.

- [ ] **Step 1:** Add the smoke step "compact places open a list on a phone":
  1. At 390×844, open `places-demo` at 1999.
  2. Click the `city` circle and expect a panel heading `city`'s label.
  3. Click a listed name and expect that name's heading.
  4. Resize to 1400×900 and expect the panel to still show the point.
  5. Press Escape and expect no panel.
- [ ] **Step 2:** Run `pnpm smoke`. Expect this step to fail.
- [ ] **Step 3:** Implement compact mode, the place panel, the bottom sheet and `--size`. A selected place id stays
      selected when the width grows, and its panel keeps showing the list.
- [ ] **Step 4:** Run `pnpm smoke`. Expect all `ok`.
- [ ] **Step 5:** Run `pnpm frames --map places-demo --at 1999 --size 390x844` with and without `--select city`, and
      look at both. Tick M2-09 and commit with the message "Add a phone layout".

### Task 10: Document the new features (M2-10)

**Files:**

- Modify: `.claude/skills/author-map/SKILL.md`, `CLAUDE.md`, `README.md`, `docs/plan.md`

- [ ] **Step 1:** In the authoring guide, add a section "Places, cards and chapters". It should cover:
  - when to use a place rather than plain points
  - setting `column.at` and `side`, and checking with frames
  - `card` lines
  - `focus` edges for dense influence maps
  - `parent` for milestones
  - `dim` with a recorded reason
  - chapters, and tuning `pace` with `playLength`
  - themes and bundled font files, including their license
  - `standardParallel`, for narrowing an equirectangular background at mid-latitudes. Explain the width formula
    `(east - west) * cos(parallel) * pixels per degree`.
- [ ] **Step 2:** List `places-demo` in `CLAUDE.md`'s layout section, and add `--size` to the frames row.
- [ ] **Step 3:** Run `pnpm check && pnpm smoke` and expect all `ok`. Compare roman-expansion frames with Task 0's
      and expect them identical. Tick M2-10 and commit with the message "Document places, cards and chapters".

## After this plan

Report to Matt with the branch name and the frames from `places-demo`, at 390 pixels and at 1400 pixels wide. Ask
before pushing or opening a pull request. The next plan, for the `hip-hop-map` project and its content pipeline,
uses `DIACHRONIC_MAPS` and `DIACHRONIC_OUT` from Task 1.
