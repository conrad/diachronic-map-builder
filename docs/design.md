# Design decisions

Settled in December 2026. Single user, no accounts, no backend.

| Decision                                                         | Why                                                                                                        |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| A JSON format plus a player, with no visual editor               | Agents write the maps. An editor would be the largest piece of work and can come later on the same format. |
| One folder per map, kept in git                                  | Self-contained, easy to compare, and git is the history.                                                   |
| Longitude and latitude by default, with any image also supported | Agents know where real places are, but not where they fall in a picture.                                   |
| Borders are imported and copied into the map                     | Agents can't draw borders from memory, and a copy can't change when the dataset does.                      |
| Animations use real time or timeline time                        | Arrivals should look the same at any speed; a 30-year conquest should take 30 years.                       |
| SVG                                                              | Sharp, easy to click and inspect, and fast enough for hundreds of items.                                   |
| Old points clear by a rule, not by dates written on each         | News is already in the data as milestones, so one number keeps a crowded map readable as it grows.         |
| Pace is derived from arrival density, with pauses at chapters    | Authors set a rate, not a speed per period, so adding points keeps it right. Pauses give time to read.     |
| A phone starts on a map's places, and can zoom out to all of it  | A wide background fitted by width is a thin strip there, mostly room for the names only a computer shows.  |

## How real-time animations stay deterministic

`sceneAt` takes the playback speed and converts milliseconds to years with it. At 15 years per second, a 400 ms fade
covers 6 years. When paused the speed is 0, so the fade has no length and the item is simply there. With a `pace`
the speed changes during play, so instead `sceneAt` measures a real-time animation in playing seconds since it
began: the integral of 1 / `speedAt` from its start to now (`secondsBetween` in `pace.ts`, from a table cached per
map). A fade takes 400 ms in a slow stretch, in a fast one and across the change between them, and a finished
animation never comes back. Chapter pauses add no playing seconds, as time stands still during them.

## Left for v2

- **Shape morphing:** borders that slide from one outline to the next instead of crossfading.
- Image or texture fills for territories.
- Points that move along a path.
- Camera movement over time.
- Tiled backgrounds, for images over about 8000 pixels.
- A visual editor and video export.

## Data licenses

- Natural Earth rasters are public domain.
- Borders from [historical-basemaps](https://github.com/aourednik/historical-basemaps) are GPL-3.0. This matters if
  the repo or a built site is distributed. Each imported file records its source in `provenance`.
