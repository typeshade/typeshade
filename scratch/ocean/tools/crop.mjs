// Enlarged crops of PNG files, side by side: node tools/crop.mjs out.png x,y,w,h scale a.png [b.png ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const [out, box, scale, ...files] = process.argv.slice(2);
const [x, y, w, h] = box.split(',').map(Number);
const k = Number(scale);
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: ['--disable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: files.length * (w * k + 6) - 6, height: h * k } });
  const cells = files.map((f) => `<div style="width:${w * k}px;height:${h * k}px;overflow:hidden;position:relative"><img src="data:image/png;base64,${readFileSync(join(res, f)).toString('base64')}" style="position:absolute;left:${-x * k}px;top:${-y * k}px;width:${1920 * k}px;height:${1080 * k}px;image-rendering:pixelated"></div>`);
  await page.setContent(`<body style="margin:0;background:#f0f;display:flex;gap:6px">${cells.join('')}</body>`);
  writeFileSync(join(res, out), await page.screenshot());
} finally {
  await browser.close();
}
