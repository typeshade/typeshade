import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const source = opt('source');
const out = opt('out', 'out/sand.tsvt');
const quality = Number(opt('quality', '0.7'));
const skipLevels = Number(opt('skip-levels', '0'));
const codec = opt('codec', 'webp');
if (!source) {
  console.error('usage: node build-archive.mjs --source <image> [--out file] [--quality 0.7] [--skip-levels n] [--codec webp|png]');
  process.exit(1);
}
const PAYLOAD = 128;
const BORDER = 4;
const CODEC_ID = codec === 'png' ? 2 : 1;

const hilbertIndex = (n, x, y) => {
  let d = 0;
  for (let s = n >> 1; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0;
    const ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      const t = x;
      x = y;
      y = t;
    }
    x &= s - 1;
    y &= s - 1;
  }
  return d;
};

const imageBytes = readFileSync(source);
const server = createServer((_, res) => {
  res.setHeader('content-type', 'image/jpeg');
  res.end(imageBytes);
}).listen(0);
const port = server.address().port;

const tiles = [];
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.exposeFunction('emitTile', (level, tx, ty, b64) => {
  tiles.push({ level, tx, ty, data: Buffer.from(b64, 'base64') });
});
page.on('console', (m) => console.log('[page]', m.text()));
await page.goto(`http://localhost:${port}/`);

const levelInfo = await page.evaluate(
  async ({ PAYLOAD, BORDER, quality, skipLevels, codec }) => {
    const bitmap = await createImageBitmap(await (await fetch('/img.jpg')).blob(), {
      colorSpaceConversion: 'none',
    });
    let w = bitmap.width;
    let h = bitmap.height;
    const base = new OffscreenCanvas(w, h);
    const bctx = base.getContext('2d', { willReadFrequently: true });
    bctx.drawImage(bitmap, 0, 0);
    let pix = bctx.getImageData(0, 0, w, h).data;
    const infos = [];
    const maxLevels = Math.ceil(Math.log2(Math.max(w, h) / PAYLOAD)) + 1;
    const tileSize = PAYLOAD + 2 * BORDER;
    const canvas = new OffscreenCanvas(tileSize, tileSize);
    const ctx = canvas.getContext('2d');
    const tileImage = ctx.createImageData(tileSize, tileSize);
    for (let level = 0; level < maxLevels; level++) {
      const tilesX = Math.ceil(w / PAYLOAD);
      const tilesY = Math.ceil(h / PAYLOAD);
      if (level >= skipLevels) {
        infos.push({ level: level - skipLevels, width: w, height: h, tilesX, tilesY });
        for (let ty = 0; ty < tilesY; ty++) {
          for (let tx = 0; tx < tilesX; tx++) {
            const d = tileImage.data;
            for (let y = 0; y < tileSize; y++) {
              const sy = (((ty * PAYLOAD + y - BORDER) % h) + h) % h;
              for (let x = 0; x < tileSize; x++) {
                const sx = (((tx * PAYLOAD + x - BORDER) % w) + w) % w;
                const s = (sy * w + sx) * 4;
                const o = (y * tileSize + x) * 4;
                d[o] = pix[s];
                d[o + 1] = pix[s + 1];
                d[o + 2] = pix[s + 2];
                d[o + 3] = 255;
              }
            }
            ctx.putImageData(tileImage, 0, 0);
            const blob = await canvas.convertToBlob({
              type: codec === 'png' ? 'image/png' : 'image/webp',
              quality,
            });
            const buf = new Uint8Array(await blob.arrayBuffer());
            let bin = '';
            for (let i = 0; i < buf.length; i += 8192) {
              bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
            }
            await window.emitTile(level - skipLevels, tx, ty, btoa(bin));
          }
        }
        console.log(`level ${level - skipLevels}: ${w}x${h}, ${tilesX * tilesY} tiles`);
      }
      if (tilesX === 1 && tilesY === 1) break;
      const nw = Math.max(1, w >> 1);
      const nh = Math.max(1, h >> 1);
      const next = new Uint8ClampedArray(nw * nh * 4);
      for (let y = 0; y < nh; y++) {
        for (let x = 0; x < nw; x++) {
          const x0 = Math.min(2 * x, w - 1);
          const x1 = Math.min(2 * x + 1, w - 1);
          const y0 = Math.min(2 * y, h - 1);
          const y1 = Math.min(2 * y + 1, h - 1);
          const o = (y * nw + x) * 4;
          for (let c = 0; c < 3; c++) {
            next[o + c] =
              (pix[(y0 * w + x0) * 4 + c] +
                pix[(y0 * w + x1) * 4 + c] +
                pix[(y1 * w + x0) * 4 + c] +
                pix[(y1 * w + x1) * 4 + c] +
                2) >>
              2;
          }
          next[o + 3] = 255;
        }
      }
      pix = next;
      w = nw;
      h = nh;
    }
    return infos;
  },
  { PAYLOAD, BORDER, quality, skipLevels, codec },
);
await browser.close();
server.close();

const levelCount = levelInfo.length;
let tileCount = 0;
for (const l of levelInfo) {
  l.firstIndex = tileCount;
  tileCount += l.tilesX * l.tilesY;
}
const HEADER = 64;
const LEVEL_ENTRY = 20;
const levelTableOffset = HEADER;
const indexOffset = levelTableOffset + levelCount * LEVEL_ENTRY;
const dataOffset = indexOffset + tileCount * 8;

const ordered = [];
for (let level = levelCount - 1; level >= 0; level--) {
  const l = levelInfo[level];
  const n = 1 << Math.ceil(Math.log2(Math.max(l.tilesX, l.tilesY, 1)));
  const inLevel = tiles
    .filter((t) => t.level === level)
    .map((t) => ({ ...t, d: hilbertIndex(n, t.tx, t.ty) }))
    .sort((a, b) => a.d - b.d);
  ordered.push(...inLevel);
}
let cursor = dataOffset;
const index = new Uint32Array(tileCount * 2);
for (const t of ordered) {
  const l = levelInfo[t.level];
  const slot = l.firstIndex + t.ty * l.tilesX + t.tx;
  index[slot * 2] = cursor;
  index[slot * 2 + 1] = t.data.length;
  cursor += t.data.length;
}
const file = Buffer.alloc(cursor);
file.write('TSVTILE1', 0, 'ascii');
const head = [1, PAYLOAD, BORDER, levelInfo[0].width, levelInfo[0].height, levelCount, tileCount, CODEC_ID, levelTableOffset, indexOffset, dataOffset, cursor];
head.forEach((v, i) => file.writeUInt32LE(v, 8 + i * 4));
levelInfo.forEach((l, i) => {
  const o = levelTableOffset + i * LEVEL_ENTRY;
  [l.width, l.height, l.tilesX, l.tilesY, l.firstIndex].forEach((v, k) => file.writeUInt32LE(v, o + k * 4));
});
Buffer.from(index.buffer).copy(file, indexOffset);
for (const t of ordered) {
  const l = levelInfo[t.level];
  const slot = l.firstIndex + t.ty * l.tilesX + t.tx;
  t.data.copy(file, index[slot * 2]);
}
writeFileSync(out, file);
console.log(`wrote ${out}: ${(cursor / 1e6).toFixed(2)} MB, ${tileCount} tiles, ${levelCount} levels, mean tile ${(ordered.reduce((a, t) => a + t.data.length, 0) / tileCount / 1024).toFixed(1)} KiB`);
