// Differences of two PNG stills in 8-bit units: node tools/diff.mjs a.png b.png [out.png]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const [a, b, out] = process.argv.slice(2);
const uri = (f) => `data:image/png;base64,${readFileSync(join(res, f)).toString('base64')}`;
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: ['--disable-gpu'] });
try {
  const page = await browser.newPage();
  const r = await page.evaluate(async ([a, b]) => {
    const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const [x, y] = [await load(a), await load(b)];
    const map = new ImageData(x.width, x.height);
    let sum = 0, over2 = 0, over8 = 0, over32 = 0, max = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      const d = Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2]));
      sum += d; max = Math.max(max, d); if (d > 2) over2++; if (d > 8) over8++; if (d > 32) over32++;
      map.data.set([Math.min(255, d * 8), Math.min(255, d * 8), Math.min(255, d * 8), 255], i);
    }
    const c = document.createElement('canvas'); c.width = x.width; c.height = x.height; c.getContext('2d').putImageData(map, 0, 0);
    const n = x.data.length / 4;
    return { mean: +(sum / n).toFixed(3), over2: +((100 * over2) / n).toFixed(3), over8: +((100 * over8) / n).toFixed(3), over32: +((100 * over32) / n).toFixed(4), max, png: c.toDataURL('image/png').split(',')[1] };
  }, [uri(a), uri(b)]);
  if (out) writeFileSync(join(res, out), Buffer.from(r.png, 'base64'));
  delete r.png;
  console.log(`${a} vs ${b}: mean ${r.mean}, pixels over 2: ${r.over2}%, over 8: ${r.over8}%, over 32: ${r.over32}%, max ${r.max}`);
} finally {
  await browser.close();
}
