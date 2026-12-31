# Diachronic map builder

Maps you scrub through time. Each map is a folder of JSON, GeoJSON and media that agents write by hand; a
TypeScript core works out what is visible at a given moment, and a React + SVG player draws it.

**To create or change a map, use the `author-map` skill.** The rest of this file is about the code.

## Commands

| Command                                  | What it does                                                                             |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm check`                             | Typecheck, lint, unit tests and map validation. Runs on every commit.                    |
| `pnpm fix`                               | Formats and applies safe lint fixes.                                                     |
| `pnpm frames --map <name> --at "52 BCE"` | Renders PNGs to `.frames/`. Read them to see what you changed. `--size WxH` for a phone. |
| `pnpm smoke`                             | Builds the site and uses it in a real browser.                                           |
| `pnpm validate [map] [--json]`           | Checks maps only, and prints the play time of maps with `pace` or `chapters`.            |
| `pnpm territory list\|import`            | Gets borders from historical-basemaps or a GeoJSON file.                                 |
| `pnpm schema`                            | Regenerates `map.schema.json`.                                                           |
| `pnpm dev`                               | The player, with a coordinate inspector. Opens maps at `?map=<name>&t=<axis position>`.  |

Every command reads maps from `DIACHRONIC_MAPS`, an absolute path to a folder of map folders (default: `maps/` here), so
another repo can keep its own. `pnpm build` writes to `DIACHRONIC_OUT` (default: `dist`). A folder outside the repo
keeps old files between builds; `pnpm build --emptyOutDir` deletes everything in it first.

## Layout

- `src/core/`: pure TypeScript with no DOM, React or file access. Scripts and player both import it.
  - `schema.ts` defines the map format. Types, validation and `map.schema.json` all derive from it.
  - `dates.ts` handles historical dates and the time axis.
  - `presets.ts` holds the animation presets.
  - `scene.ts` has `sceneAt(map, time, playbackSpeed)`, which decides everything about timing.
  - `geometry.ts` converts positions to pixels and builds SVG paths.
  - `validate.ts` has the checks a schema can't express.
- `src/player/`: draws the scene and handles input.
- `scripts/`: command-line tools, run directly by Node.
- `maps/<name>/`: `map.json`, `geometry/*.geojson`, `assets/`. `feature-demo` uses the core features, and `places-demo` shows places, arrival cards, focus edges, milestones, dimming, clearing old names, chapters and a theme.

## Rules that are easy to break

- **Timing belongs in `sceneAt`.** It must stay a pure function of its arguments. The player never starts an
  animation of its own, apart from the endless `pulse` and `flow` loops in CSS. This is what makes scrubbing,
  screenshots and tests exact, and would allow video export.
- **Written years and axis values differ for BCE.** `{ "year": -300 }` is 300 BCE, but its axis value is -299. Go
  through `startOf` and `endOf`; never do arithmetic on `year`.
- **Real-time (`ms`) animations only show while playing.** Paused and scrubbed maps show settled states, so `pnpm
  frames` never catches one midway. Timeline (`years`) animations always show.
- **Imports include the file extension**, and the syntax is limited to what Node can strip (no enums or parameter
  properties), because the scripts run without a build step.

## Common changes

- **New animation preset:** add an entry in `presets.ts`, then run `pnpm schema`.
- **New field in the format:** add it to `schema.ts` with a `.describe()`, use it in the player, run `pnpm schema`,
  show it in `maps/feature-demo`, and mention it in the `author-map` skill if authors need advice about it.
- **New map projection:** extend the union in `schema.ts` and both functions at the top of `geometry.ts`.

After any visual change, render frames and look at them. After changing playback, input or the panel, run `pnpm smoke`.

Decisions, and what was left for v2, are in `docs/design.md`.
