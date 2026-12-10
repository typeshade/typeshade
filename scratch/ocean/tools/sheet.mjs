// Rows of PNG tiles, enlarged without smoothing: node tools/sheet.mjs out.png a,b,c [a,b,c ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const [out, ...rows] = process.argv.slice(2);
// TILE=<width> sets another tile width (16:9) and draws it smoothed, for downscaled stills.
const tile = Number(process.env.TILE ?? 576);
const columns = Math.max(...rows.map((r) => r.split(',').length));
const uri = (f) => `data:image/png;base64,${readFileSync(join(res, f)).toString('base64')}`;
const html = `<body style="margin:0;background:#000">${rows.map((r) => `<div style="display:flex;gap:4px;margin-bottom:4px">${r.split(',').map((f) => `<img src="${uri(f)}" style="width:${tile}px;height:${(tile * 9) / 16}px;image-rendering:${process.env.TILE ? 'auto' : 'pixelated'}">`).join('')}</div>`).join('')}</body>`;
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: ['--disable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: columns * (tile + 4) - 4, height: rows.length * ((tile * 9) / 16 + 4) } });
  await page.setContent(html);
  writeFileSync(join(res, out), await page.screenshot());
} finally {
  await browser.close();
}
