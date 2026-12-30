import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const [rawName, out, statsTag] = process.argv.slice(2) as [string, string, string];
const meta = JSON.parse(readFileSync(join(res, 'raw', `${statsTag}-pre-stats.json`), 'utf8')).stats;
const { W, H, exposure, O } = meta;
const b = readFileSync(join(res, 'raw', rawName));
const img = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
const rows = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
  const v = (img[(y * W + x) * 3 + c]! / O.white[c]) * exposure;
  const t = Math.min(Math.max((v * (v * 2.51 + 0.03)) / (v * (v * 2.43 + 0.59) + 0.14), 0), 1);
  rows[y * (W * 3 + 1) + 1 + x * 3 + c] = Math.round(255 * (t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055));
}
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(join(res, out), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
