---
name: author-map
description: Create or edit a map in this repo - adding events, points, connections, territories, borders, media or animation to anything under maps/, or starting a new map.
---

# Authoring a map

Edit `maps/<name>/map.json` directly. `map.schema.json` documents every field; `maps/roman-expansion` is a full
example with real geography, and `maps/feature-demo` shows each feature on a plain image.

Loop: edit, `pnpm validate <name>`, `pnpm frames --map <name> --at "<date>"`, look at the PNG, repeat. Fix every
error, and either fix each warning or know why it is intended. The validator can't see overlapping labels, a line
bending the wrong way, or a border in the wrong place. Only the picture shows those.

## Starting a map

1. Create `maps/<name>/` with `map.json`, `assets/` and `geometry/`. The folder name is the map's name.
2. Choose the background. For real places use an `equirectangular` image and write positions as
   `[longitude, latitude]`, in that order. Cropping the one in `roman-expansion` works within its bounds; elsewhere,
   crop a public-domain Natural Earth raster (naturalearthdata.com, "Natural Earth II"):
   - `width = (east - west) * pixels per degree`, and the same for height.
   - Keep the longer side under 8000 pixels.
   - On macOS, `sips -c <height> <width> --cropOffset <top> <left> -s format jpeg in.tif --out background.jpg` crops
     without extra tools. `left = (west + 180) * pixels per degree` and `top = (90 - north) * pixels per degree`.
   - Other projections, such as Web Mercator, will put everything in the wrong place.
3. For an invented or scanned map use the `image` projection, with positions as `[x, y]` fractions from the top left.
   Look at the image to estimate them, then check with `pnpm frames`. A person can read exact positions off
   `pnpm dev` with "Inspect coordinates".

## Dates

- Write `"c. 300 BCE"`, `"May 1453"`, `"29 May 1453"` or `{ "year": -300, "approx": true }`. Use only the precision
  the evidence supports.
- `start` counts from the beginning of the date and `end` through the end of it, so `"1453"` covers the whole year.
- Give events an `end` a few years or decades later, or the map fills up. Omit it for places that last.
- Use `dim: { "from": ..., "reason": ... }` on a point that has gone quiet but should stay on the map. It is drawn dimmer from that date, and the panel says why. Keep `dim.from` between `start` and `end`.

## Territories

Never write border coordinates yourself. Import them:

```sh
pnpm territory list --year "100 BCE" --match rom
pnpm territory import --map <name> --id rome-100bce --year "100 BCE" --where "SUBJECTO=Roman Republic"
```

- `SUBJECTO` is the ruling power, so it includes dependencies. `NAME` is the region itself. Spellings change between
  snapshots ("Rome", "Roman Republic", "Roman Empire"), so list each year before importing from it.
- `--where` can repeat, and the matches merge into one shape. `--file` imports from any GeoJSON file instead.
- A keyframe's `date` is when the change began, which is usually earlier than the snapshot's year. The snapshot for
  1 BCE includes Gaul, so `roman-expansion` starts that transition in 52 BCE.
- The data is approximate. Look at what you imported, and tell the user where it disagrees with the history.

## Animation

- `ms` is for polish: how a marker pops in during playback. The defaults are usually right.
- `years` is for change that itself took time: a campaign advancing, a conquest spreading. It shows when scrubbing.
- To make a line arrive as its destination appears, give it an earlier `start` and a `draw` lasting the difference.
- `pulse` and `flow` draw the eye constantly. Use them on one or two items, such as a trade route.

## Chapters and pace

- `timeline.chapters` splits a long story into sections, each with a `title`, a `start` and a sentence or two of
  `text`. List them in date order. Playback pauses at each chapter start (except one at the timeline's start) so
  people can read it, and viewers can jump between chapters.
- `timeline.pace` slows playback where points arrive close together, so each arrival is seen. `yearsPerSecond`
  becomes the top speed. Start with `arrivalsPerSecond` around 1 and a `minYearsPerSecond` that keeps the busiest
  stretch moving, then check the total running time with `playLength` (exported from `src/core`). Milestones don't
  count as arrivals.

## Media and facts

- Put files in `assets/` and refer to them as `assets/<file>`. `https://` URLs also work, and YouTube and Vimeo
  pages are embedded. Resize photos to about 1000 pixels.
- Fill in `source`, `license` and `credit` for anything taken from the web. The player shows them.
- Every date and claim will be read as fact. Check ones you are unsure of, mark uncertain dates `approx`, and say so
  in the description when a location or route is disputed or simplified.
