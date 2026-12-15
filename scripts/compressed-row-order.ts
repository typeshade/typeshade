// The row order of a compressed write on WebGL2 and WebGPU (change 0186, C2; Rule 11.11; Rule 13.3).
//
// WHAT IT PROVES. The real `webgl2Device` and `webgpuDevice` of Chromium write the same known BC1
// and ASTC 4x4 blocks in two ways: block by block with an origin, and in one write of 8 x 8 texels
// with two blocks per row. A shader samples the texture and the script reads the texels back.
// Both tiers must give the same texels: block (0, 0) is at the top left, the first block of a row
// is the left one, and the rows inside a BC1 block run top down. The ASTC blocks are void-extent
// (one colour each), so they prove the order of blocks, not the rows inside a block.
//
// WHAT IT SKIPS. A context without the extension, or an adapter without the feature, skips that
// case and says so. A skip is "not run", never a pass. The gate fails only on a texel that differs
// or a GL error. The software backend (SwiftShader) is no hardware GPU.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { gateBrowserSettings } from './gate-browser.js';
import type { Outcome } from './compressed-row-order/page.js';

const built = await build({
  entryPoints: [fileURLToPath(new URL('./compressed-row-order/page.ts', import.meta.url))],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
});
const script = built.outputFiles[0]!.text;

const settings = gateBrowserSettings(process.env);
const browser = await chromium.launch(settings.launch);
try {
  const page = await browser.newPage();
  await page.route('http://localhost/', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>rows</title>' }),
  );
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: script });
  const outcomes = (await page.evaluate(() =>
    (globalThis as unknown as { runAll(): unknown }).runAll(),
  )) as readonly Outcome[];
  for (const o of outcomes) console.log(`${o.status.toUpperCase()}  ${o.name}: ${o.detail}`);
  const ran = outcomes.filter((o) => o.status !== 'skip').length;
  console.log(`${ran} of ${outcomes.length} cases ran on the ${settings.backend} backend`);
  if (outcomes.some((o) => o.status === 'fail')) process.exitCode = 1;
  if (settings.backend === 'software' && ran < outcomes.length) {
    console.log('FAIL  the software gate GPU must run every case, and a case was skipped');
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
