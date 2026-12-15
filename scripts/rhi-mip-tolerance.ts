// Measures the tolerance of `generateMipmaps` for the formats that Decision 5 of change 0177 does not
// make bit-exact, in the gate's headless Chromium: `bun scripts/rhi-mip-tolerance.ts`.

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { gateBrowserSettings } from './gate-browser.js';
import type { ToleranceRow } from './rhi-mip-tolerance-page.js';

const bun = (
  globalThis as {
    Bun?: {
      build(options: { entrypoints: string[]; target: 'browser'; format: 'esm' }): Promise<{
        success: boolean;
        logs: unknown[];
        outputs: { text(): Promise<string> }[];
      }>;
    };
  }
).Bun;
if (bun === undefined) throw new Error('the tolerance page needs Bun: run the script with bun');
const built = await bun.build({
  entrypoints: [fileURLToPath(new URL('./rhi-mip-tolerance-page.ts', import.meta.url))],
  target: 'browser',
  format: 'esm',
});
if (!built.success) throw new Error(built.logs.map(String).join('\n'));
const js = await built.outputs[0]!.text();
const server = createServer((request, response) => {
  if (request.url === '/page.js') {
    response.setHeader('content-type', 'text/javascript');
    response.end(js);
    return;
  }
  response.setHeader('content-type', 'text/html');
  response.end('<script type="module" src="/page.js"></script>');
}).listen(0);
const browser = await chromium.launch(gateBrowserSettings(process.env).launch);
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`);
  await page.waitForFunction(
    () => (globalThis as Record<string, unknown>)['__runMipTolerance'] !== undefined,
  );
  const rows = await page.evaluate(() =>
    (globalThis as unknown as { __runMipTolerance(): Promise<ToleranceRow[]> }).__runMipTolerance(),
  );
  for (const r of rows)
    console.log(
      `${r.backend.padEnd(7)} ${r.format.padEnd(16)} ${r.size.padEnd(6)} vs ${r.against}: ${String(r.differing)} of ${String(r.texels)} differ, max abs ${r.maxAbs.toExponential(2)}, max ${String(r.maxUlp)} ulp`,
    );
} finally {
  await browser.close();
  server.close();
}
