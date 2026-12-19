# Diachronic map builder

Maps you can scrub through time. Points, connections and territories appear, change and disappear as the date moves,
on top of any background image.

Maps are folders of plain JSON, designed for an AI agent to write. Open this repo in Claude Code and ask for one:
"make a map of the Silk Road from 200 BCE to 1400".

```sh
pnpm install
pnpm exec playwright install chromium   # for screenshots and browser tests
pnpm dev
```

`pnpm build` writes a static site to `dist/` that can be hosted anywhere.

- [CLAUDE.md](CLAUDE.md): commands and how the code is organised
- [Authoring guide](.claude/skills/author-map/SKILL.md): how to build a map
- [Design decisions](docs/design.md): why it works this way, and what comes next

Borders in the sample map come from historical-basemaps and are GPL-3.0. See the design decisions before
distributing them.
