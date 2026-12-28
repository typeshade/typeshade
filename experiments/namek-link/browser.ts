import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type LaunchOptions, type Page } from 'playwright';
import { withGateBrowser } from '../../scripts/gate-browser.js';
import { ToolMissing } from './tools.js';

export async function withBlankPage<T>(
  launch: LaunchOptions,
  run: (page: Page, browser: Browser) => Promise<T>,
): Promise<T> {
  let browser: Browser;
  try {
    browser = await chromium.launch(launch);
  } catch (e) {
    throw new ToolMissing(
      `Chromium does not start; install it: ./node_modules/.bin/playwright install --with-deps chromium\n${String(e)}`,
    );
  }
  const server = createServer((_, response) => response.end('<!doctype html><title>cost</title>'));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return withGateBrowser(
    browser,
    () => new Promise<void>((done) => server.close(() => done())),
    async () => {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`);
      return run(page, browser);
    },
  );
}
