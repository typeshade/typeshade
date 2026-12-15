// usage (from scratch/vt): node build-chunks.mjs out/sand-4k.tsvt2
// Splits a v2 archive into one file per aligned block (DESIGN 6.5) and the first 256 KiB as first.bin.
// A tile that crosses a block boundary lies in two files.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FIRST = 262144;
const source = process.argv[2];
const data = readFileSync(source);
if (data.subarray(0, 8).toString() !== 'TSVTILE2') throw new Error('not a v2 archive');
for (const kib of [64, 256]) {
  const size = kib * 1024;
  const dir = join(dirname(source), `chunks-${kib}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'first.bin'), data.subarray(0, FIRST));
  let count = 0;
  for (let b = FIRST / size; b * size < data.length; b++, count++) writeFileSync(join(dir, `b${b}.bin`), data.subarray(b * size, (b + 1) * size));
  console.log(`${dir}: first.bin and ${count} blocks of ${kib} KiB`);
}
