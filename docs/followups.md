# Review follow-ups for places-and-chapters

These are minor findings from the reviews of the `places-and-chapters` branch. None blocked the merge.

## From the final review

- **M1. `.claude/skills/author-map/SKILL.md` ("Narrow backgrounds")** says "Without it, positions land too far
  apart." That's wrong. `toPixels` (`src/core/geometry.ts:17-21`) maps bounds linearly and never reads
  `standardParallel`, so it only changes the validator's aspect-ratio warning (`validate.ts:220`). Reword: "Without
  it, `pnpm validate` warns that the image looks stretched."

  **Result:** Fixed. The text now says `pnpm validate` warns that the bounds and the image have different proportions.

- **M2. Plan vs spec: arrival cards are hidden on phones** (`MapView.tsx:299`, `!compact`). The plan chose this,
  but the spec says of the phone layout "Everything else works the same", and cards carry the photo, name and first
  release. Not a code defect; flag it for Matt to confirm, or show a smaller card above the popped circle.

  **Result:** Left alone. Matt decided to keep arrival cards hidden on phones (approved with the plan).

- **M3. MapView.tsx is now 821 lines, holding six concerns**: zoom/pan, markers, place layout, place dots/rows,
  milestones, and the card with its text measurement. Splitting out `Card.tsx` (card, measure, wrap, ellipsize) and
  `placeLayout.ts` (`rowPositions`, `layOutPlaces`, `rowsUnder`, `opacitiesOf`, `countOf`, `arrivalScale`) would
  restore cohesion and let the layout be unit tested. `rowPositions` is exported but unused outside the file, and
  its `_side` parameter is unused.

  **Result:** Fixed. The card is in `Card.tsx` and `cardText.ts`, the layout is in `placeLayout.ts` with tests, and
  `_side` is gone.

- **M4. Naming: "dim" means two things.** In `MapView.tsx`, `const dim` at :218 (edges) and :411 (PlaceDot) means
  _faded by selection_, while `DIM` and `dimmed` mean the new _gone-quiet_ dimming. Rename the locals to `faded` to
  match `faded()`/`isFaded`.

  **Result:** Fixed. They are `edgeFaded` and `placeFaded`, since plain `faded` would clash with `faded()`.

- **M5. Default color `#7a1f1f` is repeated** in `places.ts:14`, `MapView.tsx` (PlaceDot), `PlaceCircle.tsx` and the
  schema defaults. Export one constant from core.

  **Result:** Fixed. Core exports `DEFAULT_COLOR`. `--accent` in `styles.css` has the same value but a different job, so
  it stays.

- **M6. `DIACHRONIC_OUT` outside the repo is never emptied.** Vite won't empty an `outDir` outside the root, so
  hashed assets pile up across local builds (disk is the tight resource here). Set `emptyOutDir: true` when
  `DIACHRONIC_OUT` is given, or document it.

  **Result:** Documented in `CLAUDE.md`. Emptying the folder automatically would delete everything in it if the variable
  pointed at the wrong place; `pnpm build --emptyOutDir` does it on request.

- **M7. `scripts/validate.ts:23` prints `maps/<name>`** even when `DIACHRONIC_MAPS` points elsewhere. Print the
  folder name or the real path.

  **Result:** Fixed. It prints the folder name.

- **M8. A `card` array on a point whose `enter` isn't `card` is silently ignored.** A validator warning would catch
  the likely authoring slip. Same for `exit: { preset: 'card' }` (ledger, Task 5).

  **Result:** Fixed. `pnpm validate` warns about both.

- **M9. The SKILL focus-edge advice** "give influence edges a `start` at or after both points' starts" should be
  "equal to the later point's start". A focus edge that starts after its `to` point's start misses part or all of
  its arrival line, because `presence(edge)` is null until then.

  **Result:** Fixed in the skill, which also covers a `from` point that appears after `to`.

## From the fix-wave re-review

- `MapView.tsx`: `document.fonts.addEventListener` assumes `document.fonts` exists. Use `document.fonts?.`.

  **Result:** Fixed.

- A same-column arc on a `below` column bows left, across the centred names.

  **Result:** Left alone. Names there are centered, so an arc on either side crosses them, and attaching edges to the
  ends of the names would need text measurement in the layout. No map in this repo has such an edge. The skill now
  advises against `below` for places whose names connect.

- The card text width cache has no size limit. This is fine at about 100 points.

  **Result:** Left alone. It holds only text from cards that have been drawn, so each map has a finite set. About 180
  names means a few thousand short entries, not steady growth.

## From the per-task reviews

- Card: a `card` exit shows full size until the last 8% of the exit.

  **Result:** Left alone. `pnpm validate` now warns about any `card` exit, so nothing should rely on its shape.

- Card: the 3500 ms default isn't in the `map.schema.json` descriptions.

  **Result:** Fixed. The description of `card` gives it.

- Card: ellipsizing is linear.

  **Result:** Left alone. Labels are short and every width is cached, so a faster search would gain nothing noticeable.

- A placed milestone with a card arrival anchors its card at the place.

  **Result:** Fixed. The card opens from the milestone's own dot. A milestone in its parent's place has no dot, so its
  card still opens from the place.

- A selected milestone with `dim` still shows the "Less active since" line.

  **Result:** Fixed. Milestones never dim, as the schema already said.

- Leader lines of dimmed rows aren't dimmed.

  **Result:** Fixed.

- No test checks that fade and dim multiply.

  **Result:** Fixed. `emphasis.ts` holds the sum, with a test.

- An out-of-order chapter hides the warning that it falls outside the timeline.

  **Result:** Fixed. Both are reported.

- Pace speed changes in steps, with no smoothing.

  **Result:** Left alone. `secondsBetween` is exact only because the speed is constant between changes, and
  `docs/design.md` relies on that.

- Phone: arrows stop short of a popped circle.

  **Result:** Fixed. In a browser the fault was the reverse: the swollen circle covered the arrow's tip. Arrows now
  stop 3 px clear of the circle as drawn.

- Phone: the count can lack contrast on light place colours.

  **Result:** Left alone. The count uses the theme's page color on the place's color, and the author picks both;
  choosing it automatically would mean reading theme colors in code. The skill now says so.

- Phone: the circle of a selected point gets no ring.

  **Result:** Fixed.

- Phone: `15rem` is a magic number in the sheet's max height.

  **Result:** Fixed. A comment says what it is for.

- Docs: the "See Dates for `dim`" cross-reference is fragile.

  **Result:** Fixed. The advice on `dim` is all under "Dimming".

- Docs: `paced` in `scripts/validate.ts` isn't a boolean.

  **Result:** Fixed.
