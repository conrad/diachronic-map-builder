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

## Places, cards and chapters

All of this is optional. `maps/places-demo` uses each piece.

**Places.** When many points share one city or area, such as dozens of artists in one borough, give the place one dot
and list its points as a column of names. Add `places` entries with an `at`, then give each point a `place`. A point
with a `place` may omit `at`. Use plain points when each one has its own spot on the map.
- `column.side` is `left`, `right` or `below` the dot. `column.at` is where the first name goes, in the same space as
  positions; leave it out to center the names on the dot. Set both so columns don't cover each other or the coast, then
  check with `pnpm frames` and `pnpm frames --size 390x844`. Below 640 pixels of map width a place draws as a circle with a
  count, and tapping it opens the list.
- `groups` on a place adds headings in the column. A point picks one with `group`. Ungrouped points come first.
  When a column gets too long, give a group an `at`: a new column starts there, with that group and those after it.
- `marker: "star"` shows an event as a star rather than a dot.
- Avoid `below` for a place whose names connect to each other, because the lines cross the names.
- Pick place colors that contrast with the theme's `page` color, which the count on a phone is drawn in.

**Arrival cards.** `enter: { "preset": "card" }` shows a card with the name and first image when a point arrives. It
lasts 3500 ms unless you set `ms`. `card` is up to two short lines under the name, such as `["Rapper, Queens", "Debut 1994"]`.
Cards show only while playing, so they never appear in `pnpm frames`.

**Focus edges.** In a dense influence map, give the influence edges `visibility: "focus"`. They are drawn only when
the `to` point arrives during play, and while either end is selected. A `focus` edge shows whenever both ends are on the
map and either is selected. Its own `start` and `end` are not consulted for selection, so give an influence edge the
later point's `start`. A later start cuts off some or all of the line drawn as the `to` point arrives. If `from`
appears after `to`, there is no arrival line, and the edge shows only on selection. Give edges a `label`,
`description` and `source` so the panel can explain them; `source` is a link only when it starts with `https://`. Set
`panel.incoming` and `panel.outgoing` to split Connections into two headed lists.

**Milestones.** `parent` on a point makes it a milestone of another point, such as an album of an artist. It is listed
in the parent's panel and drawn only while the parent is selected. A milestone can't have a milestone, and doesn't
count as an arrival for pace.

**Dimming.** Use `dim: { "from": ..., "reason": ... }` on a point that has gone quiet but should stay on the map. It
is drawn dimmer from that date, and the panel says why. Keep `dim.from` between `start` and `end`. Write a reason that
can be checked, such as no releases or chart entries since that date, because the panel shows it as fact.

**Clearing old names.** When a map gets crowded, set `clearAfter` to a number of years. A point then leaves the map
that long after its start or its latest milestone so far, and comes back for a later milestone, or while a point it is
connected to is selected. Viewers get a "See all" button that shows every point from every year. Try a few values and
draw the busiest year with `pnpm frames`; add `--all` to check that everything fits at once. Events have no milestones,
so they leave after `clearAfter` years too.

**Chapters and pace.**
- `timeline.chapters` splits a long story into sections, each with a `title`, a `start` and a sentence or two of
  `text`. List them in date order. Playback pauses at each chapter start (except one at the timeline's start) so
  people can read it, and viewers can jump between chapters. Real-time animations already under way freeze during the
  pause and finish after it.
- `timeline.pace` slows playback where points arrive close together, so each arrival is seen. `yearsPerSecond`
  becomes the top speed. Start with `arrivalsPerSecond` around 1 and a `minYearsPerSecond` that keeps the busiest
  stretch moving (at least 0.01). `pauseMs` is the pause at each chapter, 3000 by default.
- `pnpm validate` prints the play time for any map with `pace` or `chapters`, and `playLength` (exported from
  `src/core`) gives the same number. Adjust `pace` until it is the length you want. Milestones don't count as arrivals.

**Themes.** `theme` changes colors (`page`, `ink`, `muted`, `rule`, `accent`, `stage`, `panel`) and `fonts` (`body`,
`display`, as CSS stacks) for one map. To bundle a font, put the file in `assets/` and list it in `theme.fontFiles`
with a `family`, `src`, and optional `weight` and `style`, then use that family in `fonts`. Bundle only fonts whose
license allows it, such as OFL fonts, and keep the license file next to them. Omit `theme` for the default look.

**Narrow backgrounds.** Some equirectangular images are drawn with the horizontal scale shrunk by cos(latitude), such
as a map made at 38 degrees. Set `background.standardParallel` to that latitude, and size the image to
`(east - west) * cos(parallel) * pixels per degree` wide. Without it, `pnpm validate` warns that the bounds and the
image have different proportions.

## Media and facts

- Put files in `assets/` and refer to them as `assets/<file>`. `https://` URLs also work, and YouTube and Vimeo
  pages are embedded. Resize photos to about 1000 pixels.
- Fill in `source`, `license` and `credit` for anything taken from the web. The player shows them.
- Every date and claim will be read as fact. Check ones you are unsure of, mark uncertain dates `approx`, and say so
  in the description when a location or route is disputed or simplified.
