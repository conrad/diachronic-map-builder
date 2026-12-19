import { type Browser, chromium, type Page } from 'playwright';
import { fail } from './lib.ts';

export const launch = (): Promise<Browser> =>
  chromium
    .launch()
    .catch((error: Error) =>
      fail(
        error.message.includes("Executable doesn't exist")
          ? 'Run `pnpm exec playwright install chromium` once.'
          : error.message,
      ),
    );

/** Opens a page that records everything the browser complains about. */
export async function openPage(browser: Browser, size = { width: 1400, height: 900 }) {
  const page = await browser.newPage({ viewport: size });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on(
    'response',
    (response) => response.status() >= 400 && problems.push(`${response.status()} ${response.url()}`),
  );
  return { page, problems };
}

/** Waits for the map and every picture on it, or exits with what the page says went wrong. */
export async function mapReady(page: Page) {
  await page.waitForSelector('.map > svg image, [data-error]');
  const error = page.locator('[data-error]');
  if (await error.count()) fail(await error.innerText());
  await page.evaluate(async () => {
    const sources = [...document.querySelectorAll('svg image, .panel img')].map(
      (element) => element.getAttribute('href') ?? (element as HTMLImageElement).src,
    );
    await Promise.all(
      [...new Set(sources)].map((src) => {
        const image = new Image();
        image.src = src;
        return image.decode();
      }),
    );
    await document.fonts.ready;
  });
}
