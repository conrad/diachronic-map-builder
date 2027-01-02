/** pnpm smoke: builds the site and uses it in a real browser the way a viewer would. */
import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright';
import { build, preview } from 'vite';
import { launch, mapReady, openPage } from './browser.ts';
import { fail, mapNames, ROOT } from './lib.ts';

await build({ root: ROOT, logLevel: 'error' });
const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 0, host: '127.0.0.1' } });
const address = server.resolvedUrls?.local[0] ?? fail('The preview server did not start.');
const browser = await launch();

async function withPage(query: string, run: (page: Page) => Promise<void>, size?: { width: number; height: number }) {
  const { page, problems } = await openPage(browser, size);
  await page.goto(`${address}${query}`);
  await run(page);
  assert.deepEqual(problems, [], `problems on ${query || 'the index page'}`);
  await page.close();
}

const SMALL_PHONE = { width: 360, height: 640 };
const PHONES = [{ width: 390, height: 844 }, SMALL_PHONE];
const COMPUTER = { width: 1400, height: 900 };

/** Where each matching element is on the page, whether or not it is scrolled into view. */
const boxes = (found: Locator) =>
  found.evaluateAll((elements) =>
    elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height, name: element.getAttribute('aria-label') ?? element.textContent };
    }),
  );
type Box = Awaited<ReturnType<typeof boxes>>[number];

function assertFingerSized(found: Box[], where: string) {
  assert.ok(found.length > 0, `nothing to measure ${where}`);
  for (const { name, width, height } of found)
    assert.ok(width >= 43.99 && height >= 43.99, `${name} is ${width}x${height} ${where}`);
}

const overlaps = (a: Box, b: Box) =>
  a.x + a.width - b.x > 0.01 &&
  b.x + b.width - a.x > 0.01 &&
  a.y + a.height - b.y > 0.01 &&
  b.y + b.height - a.y > 0.01;

function assertApart(found: Box[], where: string) {
  found.forEach((a, i) => {
    for (const b of found.slice(i + 1)) assert.ok(!overlaps(a, b), `${a.name} overlaps ${b.name} ${where}`);
  });
}

/** Scrolls a panel as far as it goes, and says how far that was. */
const scrollToEnd = (panel: Locator) =>
  panel.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    return element.scrollTop;
  });

const hasPlacesDemo = mapNames().includes('places-demo');
const hasRomanExpansion = mapNames().includes('roman-expansion');
const hasFeatureDemo = mapNames().includes('feature-demo');

const steps: Record<string, () => Promise<void>> = {
  'the index lists every map': () =>
    withPage('', async (page) => {
      // A lone map opens directly instead of showing the index.
      if (mapNames().length === 1) return mapReady(page);
      for (const name of mapNames()) await page.getByRole('link', { name, exact: true }).waitFor();
    }),

  'every map renders': async () => {
    for (const name of mapNames()) await withPage(`?map=${name}`, mapReady);
  },
};

// These steps use feature-demo, so they only run where that map exists.
const featureSteps: Record<string, () => Promise<void>> = {
  'playing moves the date and animates arrivals; the scrubber pauses': () =>
    withPage('?map=feature-demo&t=1000', async (page) => {
      await mapReady(page);
      const date = page.locator('.date');
      const before = await date.innerText();
      await page.getByRole('button', { name: 'Play' }).click();
      await page.waitForFunction((text) => document.querySelector('.date')?.textContent !== text, before);
      // The tower arrives during playback, so it must pass through a partly visible state.
      await page.waitForFunction(
        () => {
          const opacity = Number(document.querySelector('[data-id=tower]')?.getAttribute('opacity'));
          return opacity > 0 && opacity < 1;
        },
        undefined,
        { polling: 'raf' },
      );
      await page.getByRole('slider', { name: 'Date' }).press('ArrowRight');
      await page.getByRole('button', { name: 'Play' }).waitFor();
    }),

  'a point opens its panel with every kind of media, and connections lead onward': () =>
    withPage('?map=feature-demo&t=1060', async (page) => {
      await mapReady(page);
      await page.locator('[data-id=harbor]').click();
      const panel = page.getByRole('complementary');
      await panel.getByRole('heading', { name: 'Harbor' }).waitFor();
      for (const kind of ['audio', 'video']) {
        await panel.locator(kind).evaluate(async (element) => {
          const player = element as HTMLMediaElement;
          player.muted = true;
          await player.play();
        });
      }
      await panel.locator('img').evaluate((image) => (image as HTMLImageElement).decode());
      await panel.getByRole('button', { name: /Tower/ }).click();
      await panel.getByRole('heading', { name: 'Tower' }).waitFor();
      await page.keyboard.press('Escape');
      await panel.getByRole('heading', { name: 'Tower' }).waitFor({ state: 'detached' });
    }),

  'dragging pans a zoomed map without selecting anything': () =>
    withPage('?map=feature-demo&t=1060', async (page) => {
      await mapReady(page);
      const x = async () => (await page.locator('[data-id=harbor] .dot').boundingBox())?.x ?? Number.NaN;
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await page.getByRole('button', { name: 'Zoom in' }).click();
      const before = await x();
      await page.mouse.move(700, 400);
      await page.mouse.down();
      await page.mouse.move(760, 400, { steps: 4 });
      await page.mouse.up();
      assert.ok(Math.abs((await x()) - before - 60) < 1, 'the map followed the pointer');
      assert.equal(await page.getByRole('complementary').count(), 0);
      // Once released, the map must no longer follow the pointer.
      const released = await x();
      await page.mouse.move(500, 300, { steps: 3 });
      assert.equal(await x(), released, 'the map stayed put after release');
    }),

  'an unzoomed map refits when the window changes, even after a drag': () =>
    withPage('?map=feature-demo&t=1060', async (page) => {
      await mapReady(page);
      await page.mouse.move(700, 400);
      await page.mouse.down();
      await page.mouse.move(760, 400, { steps: 4 });
      await page.mouse.up();
      await page.setViewportSize({ width: 390, height: 800 });
      await page.locator('[data-id=harbor]').click({ timeout: 5000 });
      await page.getByRole('complementary').getByRole('heading', { name: 'Harbor' }).waitFor();
    }),
};
if (hasFeatureDemo) Object.assign(steps, featureSteps);

// These steps use places-demo.
const placesSteps: Record<string, () => Promise<void>> = {
  'an arrival card shows while playing': () =>
    // Mira Holt arrives in 1980, about a second after this, and playback pauses there for a chapter.
    withPage('?map=places-demo&t=1979', async (page) => {
      await mapReady(page);
      assert.equal(await page.locator('.card').count(), 0, 'no card while paused');
      await page.getByRole('button', { name: 'Play' }).click();
      await page.locator('.card').first().waitFor({ timeout: 8000 });
      await page.locator('[data-id=north-shore-to-mira-holt]').waitFor({ timeout: 8000 });
    }),

  'next chapter moves to the chapter start': () =>
    withPage('?map=places-demo&t=1975', async (page) => {
      await mapReady(page);
      await page.getByRole('heading', { name: 'Beginnings' }).waitFor();
      await page.getByRole('button', { name: 'Next chapter' }).click();
      await page.getByRole('heading', { name: 'The town wakes' }).waitFor();
      assert.match(await page.locator('.date').innerText(), /1980/);
      await page.getByRole('button', { name: 'Next chapter' }).click();
      assert.equal(
        await page.getByRole('button', { name: 'Next chapter' }).isDisabled(),
        true,
        'no chapter after the last',
      );
      await page.getByRole('button', { name: 'Previous chapter' }).click();
      assert.match(await page.locator('.date').innerText(), /1980/);
    }),

  'selecting fades unrelated items': () =>
    withPage('?map=places-demo&t=1999', async (page) => {
      await mapReady(page);
      assert.equal(await page.locator('.faded').count(), 0, 'nothing faded before selecting');
      await page.locator('.name[data-id=dee-and-the-tide]').click();
      await page.locator('.faded').first().waitFor();
      await page.getByRole('complementary').getByRole('heading', { name: 'Along the way' }).waitFor();
      await page.locator('.milestone[data-id=dee-hill-town-show]').waitFor();
      assert.equal(await page.locator('.milestone[data-id=dee-first-record]').count(), 0, 'home milestone not drawn');
      await page.keyboard.press('Escape');
      await page.getByRole('complementary').waitFor({ state: 'detached' });
      assert.equal(await page.locator('.faded').count(), 0, 'nothing faded after Escape');
      assert.equal(await page.locator('.milestone').count(), 0, 'milestones hidden after Escape');
    }),

  'old names leave the map, and "See all" brings everyone back': () =>
    // Ada Reyes arrived in 1972, more than the map's 24 years before this.
    withPage('?map=places-demo&t=1999', async (page) => {
      await mapReady(page);
      const ada = page.locator('.name[data-id=ada-reyes]');
      const all = page.getByRole('button', { name: 'See all' });
      assert.equal(await ada.count(), 0, 'an old name is off the map');
      await all.click();
      await ada.waitFor();
      assert.equal(await page.locator('.date').innerText(), 'All years');
      await page.getByRole('slider', { name: 'Date' }).press('ArrowRight');
      await ada.waitFor({ state: 'detached' });
      assert.equal(await all.getAttribute('aria-pressed'), 'false', 'moving the date turns it off');
      await all.click();
      await ada.waitFor();
      await page.getByRole('button', { name: 'Play' }).click();
      await ada.waitFor({ state: 'detached' });
    }),

  'compact places open a list on a phone': async () => {
    const { page, problems } = await openPage(browser, { width: 390, height: 844 });
    await page.goto(`${address}?map=places-demo&t=1995`);
    await mapReady(page);
    const panel = page.getByRole('complementary');
    await page.locator('.place-circle[data-id=city]').click();
    await panel.getByRole('heading', { name: 'Port City' }).waitFor();
    // The timeline stays usable under the sheet, with a slider tall enough for a finger.
    const slider = page.getByRole('slider', { name: 'Date' });
    assert.ok(await slider.isVisible(), 'the date slider shows while the panel is open');
    assert.ok(((await slider.boundingBox())?.height ?? 0) >= 44, 'the date slider is at least 44 pixels tall');
    await panel.getByRole('button', { name: 'Ada Reyes' }).click();
    await panel.getByRole('heading', { name: 'Ada Reyes' }).waitFor();
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.locator('.name[data-id=ada-reyes]').waitFor();
    await panel.getByRole('heading', { name: 'Ada Reyes' }).waitFor();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    // A selected place stays selected when the window grows, and keeps its list.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.place-circle[data-id=city]').click();
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.locator('.name[data-id=ada-reyes]').waitFor();
    await panel.getByRole('button', { name: 'Ada Reyes' }).waitFor();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    assert.deepEqual(problems, [], 'problems on the phone');
    await page.close();
  },

  'phone controls are big enough for a finger, and clear of each other': async () => {
    // The city lists its names; the harbor has a connection with a source.
    for (const size of PHONES)
      for (const select of ['city', 'harbor'])
        await withPage(
          `?map=places-demo&t=1999&select=${select}`,
          async (page) => {
            await mapReady(page);
            const panel = page.getByRole('complementary');
            const where = `for ${select} at ${size.width}x${size.height}`;
            const zoom = page.locator('.zoom button');
            const seeAll = page.getByRole('button', { name: 'See all' });
            assertFingerSized(await boxes(panel.getByRole('button', { name: 'Close' })), where);
            assertFingerSized(await boxes(zoom), where);
            assertFingerSized(await boxes(panel.locator('li button')), where);
            if (select === 'harbor') assertFingerSized(await boxes(panel.getByRole('link', { name: 'Source' })), where);
            assertFingerSized(await boxes(seeAll), where);
            assertApart(await boxes(panel.locator('button, a')), where);
            await scrollToEnd(panel);
            assertApart(await boxes(panel.locator('button, a')), `${where}, scrolled to the end`);
            const play = page.getByRole('button', { name: 'Play' });
            const slider = page.getByRole('slider', { name: 'Date' });
            const outside = await Promise.all([zoom, play, seeAll, slider].map(boxes));
            assertApart(outside.flat(), where);
          },
          size,
        );
  },

  'the close button stays in view while a phone panel scrolls': async () => {
    for (const select of ['city', 'harbor'])
      await withPage(
        `?map=places-demo&t=1999&select=${select}`,
        async (page) => {
          await mapReady(page);
          const panel = page.getByRole('complementary');
          const close = panel.getByRole('button', { name: 'Close' });
          assert.ok((await scrollToEnd(panel)) > 0, `the ${select} panel scrolls`);
          const [outer] = await boxes(panel);
          const [inner] = await boxes(close);
          assert.ok(outer && inner, 'the panel and its close button are there');
          assert.ok(
            inner.y >= outer.y - 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5,
            `close is in view in the ${select} panel: ${inner.y} in ${outer.y} to ${outer.y + outer.height}`,
          );
          await close.click();
          await panel.waitFor({ state: 'detached' });
        },
        SMALL_PHONE,
      );
  },

  'the page does not scroll on a phone': async () => {
    for (const size of PHONES)
      for (const query of ['?map=places-demo&t=1999', '?map=places-demo&t=1999&select=city'])
        await withPage(
          query,
          async (page) => {
            await mapReady(page);
            const height = await page.evaluate(() => document.documentElement.scrollHeight);
            assert.ok(height <= size.height, `the page is ${height} tall on a ${size.height} screen at ${query}`);
            const [slider] = await boxes(page.getByRole('slider', { name: 'Date' }));
            assert.ok((slider?.height ?? 0) >= 44, 'the date slider is still at least 44 pixels tall');
          },
          size,
        );
  },

  'long words wrap in panels, and the computer layout keeps its sizes': async () => {
    const word = 'a'.repeat(120);
    for (const size of [...PHONES, COMPUTER])
      for (const select of ['city', 'harbor'])
        await withPage(
          `?map=places-demo&t=1999&select=${select}`,
          async (page) => {
            await mapReady(page);
            const panel = page.getByRole('complementary');
            const where = `for ${select} at ${size.width}x${size.height}`;
            if (size === COMPUTER && select === 'city') {
              const zoom = await boxes(page.locator('.zoom button'));
              for (const { width, height } of zoom)
                assert.ok(Math.abs(width - 31.5) < 0.5 && Math.abs(height - 31.5) < 0.5, 'zoom keeps its size');
              assert.ok((zoom[1]?.y ?? 0) > (zoom[0]?.y ?? 0) && zoom[1]?.x === zoom[0]?.x, 'zoom stays stacked');
              for (const name of ['The Lanterns', 'Bo Marsh', 'Cass Oduya']) {
                const [row] = await boxes(panel.getByRole('button', { name }));
                assert.ok(Math.abs((row?.height ?? 0) - 22.5) < 0.5, `${name} keeps its height`);
              }
              const [seeAll] = await boxes(page.getByRole('button', { name: 'See all' }));
              assert.ok(Math.abs((seeAll?.height ?? 0) - 39) < 0.5, '"See all" keeps its height');
              const close = panel.getByRole('button', { name: 'Close' });
              assert.notEqual(await close.evaluate((element) => getComputedStyle(element).position), 'sticky');
            }
            const target =
              select === 'city'
                ? panel.getByRole('button', { name: 'The Lanterns' })
                : panel.getByRole('heading').first();
            await target.evaluate((element, text) => element.append(text), word);
            const over = await panel.evaluate((element) => element.scrollWidth - element.clientWidth);
            assert.ok(over <= 0, `the panel scrolls ${over} pixels sideways ${where}`);
            // A phone panel can widen along with its content, so the page has to be checked too.
            const width = await page.evaluate(() => document.documentElement.scrollWidth);
            assert.ok(width <= size.width, `the page is ${width} wide ${where}`);
          },
          size,
        );
  },

  // No circle in this map is near a corner, so this stands in a wide map, whose background is 2.9 times as wide as it
  // is tall and so leaves a band above itself.
  'the zoom buttons keep clear of the circles on a phone': async () => {
    for (const size of PHONES)
      for (const select of ['', '&select=city'])
        await withPage(
          `?map=places-demo&t=1999${select}`,
          async (page) => {
            await mapReady(page);
            const where = `at ${size.width}x${size.height}${select}`;
            const zoom = await boxes(page.locator('.zoom button'));
            const circles = await boxes(page.locator('.place-circle .dot'));
            assert.ok(circles.length > 0, `circles show ${where}`);
            for (const button of zoom)
              for (const circle of circles) assert.ok(!overlaps(button, circle), `zoom covers a circle ${where}`);
            if (size !== SMALL_PHONE || !select) return;
            const [map] = await boxes(page.locator('.map'));
            assert.ok(map, 'the map is there');
            const band = (map.height - size.width / 2.9) / 2;
            const depth = Math.max(...zoom.map((button) => button.y + button.height)) - map.y;
            assert.ok(depth <= band, `zoom reaches ${depth} down, into a wide map starting at ${band}`);
          },
          size,
        );
  },

  'events in a phone list have a star in place of the dot': async () => {
    await withPage(
      '?map=places-demo&t=1999&select=city',
      async (page) => {
        await mapReady(page);
        const panel = page.getByRole('complementary');
        const event = panel.getByRole('button', { name: 'Event First harbor festival', exact: true });
        assert.ok(await event.getByRole('img', { name: 'Event' }).isVisible(), 'the event shows a star');
        assert.equal(await event.locator('i[aria-hidden]').isVisible(), false, 'the event has no dot');
        const other = panel.getByRole('button', { name: 'The Lanterns', exact: true });
        assert.ok(await other.locator('i[aria-hidden]').isVisible(), 'another name keeps its dot');
        assert.equal(await other.locator('.star').count(), 0, 'another name has no star');
      },
      PHONES[0],
    );
    await withPage('?map=places-demo&t=1999&select=city', async (page) => {
      await mapReady(page);
      const panel = page.getByRole('complementary');
      const event = panel.getByRole('button', { name: 'First harbor festival', exact: true });
      assert.ok(await event.locator('i[aria-hidden]').isVisible(), 'a computer list keeps the dot');
      assert.equal(await panel.locator('.star:visible').count(), 0, 'no star on a computer');
    });
  },
};
if (hasPlacesDemo) Object.assign(steps, placesSteps);

// These steps use roman-expansion, the demo map with linked captions and a tall panel.
const romanSteps: Record<string, () => Promise<void>> = {
  // The panel shrinks the map to its smallest here, which brings circles and the image's edge closest to the zoom row.
  'the zoom buttons stay clear when a tall panel shrinks the map': async () => {
    // Londinium sits nearest the map's top left corner, and shows in the two later cases.
    const cases = [
      ...PHONES.map((size) => ({ size, query: 't=-50&select=alesia' })),
      { size: { width: 390, height: 844 }, query: 't=150&select=sarmizegetusa' },
      { size: SMALL_PHONE, query: 't=150&select=rome' },
    ];
    for (const { size, query } of cases)
      await withPage(
        `?map=roman-expansion&${query}`,
        async (page) => {
          await mapReady(page);
          const where = `at ${size.width}x${size.height}, ${query}`;
          const zoom = await boxes(page.locator('.zoom button'));
          const [ring] = await boxes(page.locator('.marker .selection'));
          assert.ok(ring, `the selected circle shows ${where}`);
          for (const button of zoom) assert.ok(!overlaps(button, ring), `zoom covers the selected circle ${where}`);
          const circles = await boxes(page.locator('.marker .dot'));
          assert.ok(circles.length > 1, `circles show ${where}`);
          for (const button of zoom)
            for (const circle of circles) assert.ok(!overlaps(button, circle), `zoom covers a circle ${where}`);
          const [map] = await boxes(page.locator('.map'));
          assert.ok(map, 'the map is there');
          // Where a map 2.9 times as wide as it is tall would start, as in the step on places-demo.
          const band = (map.height - size.width / 2.9) / 2;
          const depth = Math.max(...zoom.map((button) => button.y + button.height)) - map.y;
          assert.ok(depth <= band, `zoom reaches ${depth} down, into a wide map starting at ${band} ${where}`);
          const title = await boxes(page.locator('.title :is(h1, p)'));
          for (const button of zoom)
            for (const text of title) assert.ok(!overlaps(button, text), `zoom covers the title ${where}`);
        },
        size,
      );
  },

  'a caption link is big enough for a finger': () =>
    withPage(
      '?map=roman-expansion&t=-50&select=alesia',
      async (page) => {
        await mapReady(page);
        const panel = page.getByRole('complementary');
        const link = panel.locator('figcaption a');
        assertFingerSized(await boxes(link), 'under a picture');
        await scrollToEnd(panel);
        assertApart(await boxes(panel.locator('button, a')), 'with the panel scrolled to the end');
      },
      SMALL_PHONE,
    ),
};
if (hasRomanExpansion) Object.assign(steps, romanSteps);

let failed = false;
try {
  for (const [name, run] of Object.entries(steps)) {
    try {
      await run();
      console.log(`ok   ${name}`);
    } catch (error) {
      failed = true;
      console.log(`FAIL ${name}\n${(error as Error).message}`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
