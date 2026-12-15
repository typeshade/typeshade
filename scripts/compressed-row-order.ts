// The row order of a compressed write on WebGL2 (change 0186, C2; Rule 13.3).
//
// WHAT IT PROVES. The WebGL2 RHI writes known BC1 and ASTC blocks with `compressedTexSubImage2D`,
// and a shader samples the texels where WebGPU `writeTexture` would put them: the data of row 0
// is texel row 0, the first block of a row is the left one, and the rows inside a BC1 block run
// top down. It runs the real `webgl2Device` in Chromium and reads the sampled texels back.
//
// WHAT IT SKIPS. A context without the extension of a case skips that case and says so. A skip is
// "not run", never a pass. The gate fails only on a texel that differs or a GL error.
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
  await page.setContent('<!doctype html><title>rows</title>');
  await page.addScriptTag({ content: script });
  const outcomes = (await page.evaluate(() =>
    (globalThis as unknown as { runAll(): unknown }).runAll(),
  )) as readonly Outcome[];
  for (const o of outcomes) console.log(`${o.status.toUpperCase()}  ${o.name}: ${o.detail}`);
  const ran = outcomes.filter((o) => o.status !== 'skip').length;
  console.log(`${ran} of ${outcomes.length} cases ran on the ${settings.backend} backend`);
  if (outcomes.some((o) => o.status === 'fail')) process.exitCode = 1;
} finally {
  await browser.close();
}
