// Score stills against the jittered supersample, in 8-bit units, and cut one crop of each:
//   node tools/aascore.mjs <prefix> truth,none,fxaa,taa[,...]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const [prefix, list] = process.argv.slice(2);
const names = list.split(',');
const W = 1920, H = 1080;
const load = (n) => readFileSync(join(res, 'raw', `aa-${prefix}-${n}.rgba`));
const truth = load(names[0]);
const regions = { all: [0, 0, W, H], horizon: [0, 370, W, 450], island: [540, 200, 1920, 395], near: [0, 700, W, H] };
const lines = [`aascore ${prefix}: mean absolute difference to ${names[0]} (8-bit units, mean of R G B) / percent of pixels with a channel off by more than 16`];
for (const name of names.slice(1)) {
  const img = load(name);
  const cells = Object.entries(regions).map(([key, [x0, y0, x1, y1]]) => {
    let sum = 0, bad = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * W + x) * 4;
      let worst = 0;
      for (let c = 0; c < 3; c++) { const d = Math.abs(img[i + c] - truth[i + c]); sum += d; worst = Math.max(worst, d); }
      if (worst > 16) bad++;
      n++;
    }
    return `${key} ${(sum / n / 3).toFixed(2)} / ${((100 * bad) / n).toFixed(2)}%`;
  });
  lines.push(`${name}: ${cells.join(' | ')}`);
}
console.log(lines.join('\n'));
writeFileSync(join(res, `aa-${prefix}.txt`), lines.join('\n') + '\n');

// Crops side by side, enlarged 4 times: the horizon at the left end of the island.
const [cx, cy, cw, ch, k] = [500, 340, 160, 100, 4];
const gap = 4;
const OW = names.length * cw * k + (names.length - 1) * gap, OH = ch * k;
const rows = Buffer.alloc((OW * 3 + 1) * OH);
names.forEach((name, t) => {
  const img = load(name);
  for (let y = 0; y < OH; y++) for (let x = 0; x < cw * k; x++) {
    const i = ((cy + Math.floor(y / k)) * W + cx + Math.floor(x / k)) * 4;
    for (let c = 0; c < 3; c++) rows[y * (OW * 3 + 1) + 1 + (t * (cw * k + gap) + x) * 3 + c] = img[i + c];
  }
});
const chunk = (type, data) => {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OW, 0); ihdr.writeUInt32BE(OH, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(join(res, `aa-${prefix}-crops.png`), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
