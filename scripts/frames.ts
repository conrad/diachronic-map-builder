/**
 * Renders a map at given dates to .frames/, so changes can be checked by looking at them.
 *
 *   pnpm frames --map rome --at "218 BCE" --at "c. 100 CE"
 *   pnpm frames --map rome --count 6            evenly spaced over the timeline
 *   pnpm frames --map rome --at "52 BCE" --select alesia     with that point's or place's panel open
 *   pnpm frames --map rome --at "52 BCE" --around 4.5,47.5 --zoom 4
 *   pnpm frames --map rome --at "52 BCE" --size 390x844     at a phone's size (default 1400x900)
 *   pnpm frames --map places-demo --at 1999 --all        with "See all" on, for maps with clearAfter
 *
 * A date renders as of the middle of the period it names.
 */
import { mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { DATE_HELP, endOf, formatTime, type Position, parseDate, startOf, toPixels } from '../src/core/index.ts';
import { launch, mapReady, openPage } from './browser.ts';
import { fail, ROOT, requireMap } from './lib.ts';

const { values } = parseArgs({
  options: {
    map: { type: 'string' },
    at: { type: 'string', multiple: true, default: [] },
    count: { type: 'string' },
    select: { type: 'string' },
    all: { type: 'boolean', default: false },
    around: { type: 'string' },
    zoom: { type: 'string', default: '3' },
    size: { type: 'string', default: '1400x900' },
  },
});

const map = requireMap(values.map);
const start = startOf(map.timeline.start);
const end = endOf(map.timeline.end);

const times = values.at.map((text) => {
  const date = parseDate(text) ?? fail(`"${text}" is not a date; ${DATE_HELP}`);
  const time = (startOf(date) + endOf(date)) / 2;
  if (time < start || time > end) fail(`${text} is outside this map's timeline.`);
  return time;
});
const count = Number(values.count ?? (times.length ? 0 : 5));
if (!Number.isInteger(count) || count < 0) fail('--count must be a whole number.');
for (let i = 0; i < count; i++) times.push(start + ((end - start) * (i + 0.5)) / count);

if (values.select && ![...map.points, ...map.places].some((item) => item.id === values.select))
  fail(`No point or place has the id "${values.select}".`);
if (values.all && map.clearAfter === undefined) fail('--all needs a map with clearAfter.');
const around = values.around?.split(',').map(Number);
if (around && (around.length !== 2 || around.some(Number.isNaN))) fail('--around takes a position, like 12.5,41.9');
const [width, height] = (/^(\d+)x(\d+)$/.exec(values.size) ?? fail('--size takes a width and height, like 390x844'))
  .slice(1)
  .map(Number) as [number, number];
const zoom = Number(values.zoom);
if (!(zoom >= 1)) fail('--zoom must be a number of at least 1.');

const folder = join(ROOT, '.frames');
mkdirSync(folder, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const address = server.resolvedUrls?.local[0] ?? fail('The development server did not start.');
const browser = await launch();
const allProblems = new Set<string>();
try {
  for (const time of times) {
    const { page, problems } = await openPage(browser, { width, height });
    const query = new URLSearchParams({ map: values.map as string, t: String(time) });
    if (values.select) query.set('select', values.select);
    if (values.all) query.set('all', '');
    await page.goto(`${address}?${query}`);
    await mapReady(page);
    if (around) {
      // Zooming about a point leaves it in place, so one wheel step at the target is all it takes.
      const [x, y] = toPixels(map.background, around as Position);
      const spot = await page
        .locator('.map > svg > g')
        .first()
        .evaluate(
          (group, [px, py]) => {
            const at = new DOMPoint(px, py).matrixTransform((group as SVGGElement).getScreenCTM() as DOMMatrix);
            return [at.x, at.y] as const;
          },
          [x, y] as const,
        );
      await page.mouse.move(...spot);
      await page.mouse.wheel(0, -Math.log(zoom) / 0.002);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
    const label = formatTime(time, end - start)
      .toLowerCase()
      .replaceAll(' ', '-');
    const detail = [
      values.size !== '1400x900' && values.size,
      values.all && 'all',
      values.select,
      around && `zoom${zoom}`,
    ]
      .filter(Boolean)
      .map((part) => `-${part}`)
      .join('');
    const file = join(folder, `${values.map}-${label}${detail}.png`);
    await page.screenshot({ path: file });
    console.log(relative(ROOT, file));
    for (const problem of problems) allProblems.add(problem);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (allProblems.size) fail(`The page reported problems:\n  ${[...allProblems].join('\n  ')}`);
