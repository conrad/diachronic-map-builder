/** pnpm smoke: builds the site and uses it in a real browser the way a viewer would. */
import assert from 'node:assert/strict';
import { build, preview } from 'vite';
import { launch, mapReady, openPage } from './browser.ts';
import { fail, mapNames, ROOT } from './lib.ts';

await build({ root: ROOT, logLevel: 'error' });
const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 0, host: '127.0.0.1' } });
const address = server.resolvedUrls?.local[0] ?? fail('The preview server did not start.');
const browser = await launch();

async function withPage(query: string, run: (page: Awaited<ReturnType<typeof openPage>>['page']) => Promise<void>) {
  const { page, problems } = await openPage(browser);
  await page.goto(`${address}${query}`);
  await run(page);
  assert.deepEqual(problems, [], `problems on ${query || 'the index page'}`);
  await page.close();
}

const hasPlacesDemo = mapNames().includes('places-demo');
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
};
if (hasPlacesDemo) Object.assign(steps, placesSteps);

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
