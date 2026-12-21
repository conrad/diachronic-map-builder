# Review follow-ups for places-and-chapters

These are minor findings from the reviews of the `places-and-chapters` branch. None blocked the merge.

## From the final review

- **M1. `.claude/skills/author-map/SKILL.md` ("Narrow backgrounds")** says "Without it, positions land too far
  apart." That's wrong. `toPixels` (`src/core/geometry.ts:17-21`) maps bounds linearly and never reads
  `standardParallel`, so it only changes the validator's aspect-ratio warning (`validate.ts:220`). Reword: "Without
  it, `pnpm validate` warns that the image looks stretched."
- **M2. Plan vs spec: arrival cards are hidden on phones** (`MapView.tsx:299`, `!compact`). The plan chose this,
  but the spec says of the phone layout "Everything else works the same", and cards carry the photo, name and first
  release. Not a code defect; flag it for Matt to confirm, or show a smaller card above the popped circle.
- **M3. MapView.tsx is now 821 lines, holding six concerns**: zoom/pan, markers, place layout, place dots/rows,
  milestones, and the card with its text measurement. Splitting out `Card.tsx` (card, measure, wrap, ellipsize) and
  `placeLayout.ts` (`rowPositions`, `layOutPlaces`, `rowsUnder`, `opacitiesOf`, `countOf`, `arrivalScale`) would
  restore cohesion and let the layout be unit tested. `rowPositions` is exported but unused outside the file, and
  its `_side` parameter is unused.
- **M4. Naming: "dim" means two things.** In `MapView.tsx`, `const dim` at :218 (edges) and :411 (PlaceDot) means
  _faded by selection_, while `DIM` and `dimmed` mean the new _gone-quiet_ dimming. Rename the locals to `faded` to
  match `faded()`/`isFaded`.
- **M5. Default color `#7a1f1f` is repeated** in `places.ts:14`, `MapView.tsx` (PlaceDot), `PlaceCircle.tsx` and the
  schema defaults. Export one constant from core.
- **M6. `DIACHRONIC_OUT` outside the repo is never emptied.** Vite won't empty an `outDir` outside the root, so
  hashed assets pile up across local builds (disk is the tight resource here). Set `emptyOutDir: true` when
  `DIACHRONIC_OUT` is given, or document it.
- **M7. `scripts/validate.ts:23` prints `maps/<name>`** even when `DIACHRONIC_MAPS` points elsewhere. Print the
  folder name or the real path.
- **M8. A `card` array on a point whose `enter` isn't `card` is silently ignored.** A validator warning would catch
  the likely authoring slip. Same for `exit: { preset: 'card' }` (ledger, Task 5).
- **M9. The SKILL focus-edge advice** "give influence edges a `start` at or after both points' starts" should be
  "equal to the later point's start". A focus edge that starts after its `to` point's start misses part or all of
  its arrival line, because `presence(edge)` is null until then.

## From the fix-wave re-review

- `MapView.tsx`: `document.fonts.addEventListener` assumes `document.fonts` exists. Use `document.fonts?.`.
- A same-column arc on a `below` column bows left, across the centred names.
- The card text width cache has no size limit. This is fine at about 100 points.

## From the per-task reviews

- Card: a `card` exit shows full size until the last 8% of the exit; the 3500 ms default isn't in the
  `map.schema.json` descriptions; ellipsizing is linear.
- A placed milestone with a card arrival anchors its card at the place.
- A selected milestone with `dim` still shows the "Less active since" line; leader lines of dimmed rows aren't
  dimmed; no test checks that fade and dim multiply.
- An out-of-order chapter hides the warning that it falls outside the timeline; pace speed changes in steps, with
  no smoothing.
- Phone: arrows stop short of a popped circle; the count can lack contrast on light place colours; the circle of a
  selected point gets no ring; `15rem` is a magic number in the sheet's max height.
- Docs: the "See Dates for `dim`" cross-reference is fragile; `paced` in `scripts/validate.ts` isn't a boolean.
