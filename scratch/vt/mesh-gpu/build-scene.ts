// Scene archive builder (COG-style static layout): one file per asset holding the tiles of all K copies in a chosen order.
// Usage: bun build-scene.ts <asset> <order L0|L1|L2> [k=64]
// File: [front matter F][TSSCN001, K, T][index: u32 scene offset of tile (copy*T + tile)][tile data, back to back in order]
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseFirstBlock } from '../geo/runtime/format';
import { placeCopies, setAsset, spec, worldBox } from './runtime/scene';

const [asset = 'coast_rocks_01', orderName = 'L1', kArg = '64'] = process.argv.slice(2);
const K = Number(kArg);
setAsset(asset);
const work = join(import.meta.dir, '..', 'work');
const short = asset.replace('coast_rocks_', '');
const dir = join(work, asset === 'coast_rocks_01' ? 'tiles64' : `tiles64-${asset}`);
const files = readdirSync(dir).filter((f) => /^c\d+\.bin$/.test(f)).sort((a, b) => Number(a.slice(1, -4)) - Number(b.slice(1, -4)));
const archive = Buffer.concat(files.map((f) => readFileSync(join(dir, f))));
const first = archive.buffer.slice(archive.byteOffset, archive.byteOffset + 65536) as ArrayBuffer;
const set = parseFirstBlock(first);
const T = set.tiles.length;
const F = Math.min(...set.tiles.map((t) => t.offset));
const placements = placeCopies(K, spec.pivot);

const hilbert = (n: number, x: number, y: number) => {
  let d = 0;
  for (let s = n / 2; s >= 1; s = Math.floor(s / 2)) {
    const rx = (x & s) > 0 ? 1 : 0;
    const ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = n - 1 - x;
        y = n - 1 - y;
      }
      [x, y] = [y, x];
    }
  }
  return d;
};

interface Rec { copy: number; tile: number; level: number; cx: number; cy: number; cz: number; h: number }
const recs: Rec[] = [];
for (let c = 0; c < K; c++)
  for (const t of set.tiles) {
    const b = worldBox(placements[c], t.lo, t.hi);
    recs.push({ copy: c, tile: t.index, level: t.level, cx: (b.lo[0] + b.hi[0]) / 2, cy: (b.lo[1] + b.hi[1]) / 2, cz: (b.lo[2] + b.hi[2]) / 2, h: 0 });
  }
const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
for (const r of recs) {
  lo[0] = Math.min(lo[0], r.cx); hi[0] = Math.max(hi[0], r.cx);
  lo[1] = Math.min(lo[1], r.cz); hi[1] = Math.max(hi[1], r.cz);
}
const N = 1 << 15;
const q = (v: number, a: number, b: number) => Math.min(N - 1, Math.floor(((v - a) / (b - a || 1)) * N));
for (const r of recs) r.h = hilbert(N, q(r.cx, lo[0], hi[0]), q(r.cz, lo[1], hi[1]));
const cmpSpatial = (a: Rec, b: Rec) => a.h - b.h || a.cy - b.cy || a.level - b.level || a.copy - b.copy || a.tile - b.tile;

let ordered: Rec[];
if (orderName === 'L1') ordered = [...recs].sort((a, b) => a.level - b.level || cmpSpatial(a, b));
else if (orderName === 'L2') {
  const sorted = [...recs].sort(cmpSpatial);
  const byKey = new Map(recs.map((r) => [r.copy * 4096 + r.tile, r]));
  const done = new Set<Rec>();
  ordered = [];
  const emit = (r: Rec) => {
    if (done.has(r)) return;
    const parent = set.tiles[r.tile].parent;
    if (parent) emit(byKey.get(r.copy * 4096 + parent.index)!);
    done.add(r);
    ordered.push(r);
  };
  for (const r of sorted) emit(r);
} else if (orderName === 'L0') {
  const copyH = new Map<number, number>();
  for (const r of recs) if (r.tile === 0) copyH.set(r.copy, r.h);
  const byOffset = [...set.tiles].sort((a, b) => a.offset - b.offset).map((t) => t.index);
  const copies = [...copyH.keys()].sort((a, b) => copyH.get(a)! - copyH.get(b)! || a - b);
  const byKey = new Map(recs.map((r) => [r.copy * 4096 + r.tile, r]));
  ordered = copies.flatMap((c) => byOffset.map((i) => byKey.get(c * 4096 + i)!));
} else throw new Error(`unknown order ${orderName}`);

const H = F + 16 + K * T * 4;
const offsets = new Uint32Array(K * T);
let cursor = H;
for (const r of ordered) {
  offsets[r.copy * T + r.tile] = cursor;
  cursor += set.tiles[r.tile].length;
}
const file = Buffer.alloc(cursor);
archive.copy(file, 0, 0, F);
file.write('TSSCN001', F, 'latin1');
file.writeUInt32LE(K, F + 8);
file.writeUInt32LE(T, F + 12);
Buffer.from(offsets.buffer).copy(file, F + 16);
for (const r of ordered) {
  const t = set.tiles[r.tile];
  archive.copy(file, offsets[r.copy * T + r.tile], t.offset, t.offset + t.length);
}
mkdirSync(work, { recursive: true });
const out = join(work, `scene-${short}-${orderName}.bin`);
writeFileSync(out, file);
const perLevel = [...new Set(set.tiles.map((t) => t.level))].map((l) => set.tiles.filter((t) => t.level === l).length);
console.log(JSON.stringify({ out, order: orderName, K, T, frontMatter: F, indexBytes: K * T * 4, headerBytes: H, fileBytes: cursor, perLevel, tileBytesPerCopy: set.tiles.reduce((a, t) => a + t.length, 0) }));
