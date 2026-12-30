// Rebuilds the L1 scene archive with another tile payload. Same tile hierarchy, same byte order of (copy, tile) records.
// Usage: bun codec/build-codec-scene.ts <asset> <c1|c3> [order=L1]
// Header word at byte 88 of the front matter holds the codec id: 0 = C0 meshopt, 1 = C1 meshopt + deflate-raw, 3 = C3 Draco (16-bit lattice positions, oct bytes as generic attribute).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBase, decodeC0, deflateRaw, encodeDraco, decodeDraco, work } from './lib';

const [asset = 'coast_rocks_01', codec = 'c1', orderName = 'L1'] = process.argv.slice(2);
const short = asset.replace('coast_rocks_', '');
const t0 = performance.now();
const base = await loadBase(asset);
const src = readFileSync(join(work, `scene-${short}-${orderName}.bin`));
const set = base.set;
const T = set.tiles.length;
const F = Math.min(...set.tiles.map((t) => t.offset));
const sv = new DataView(src.buffer, src.byteOffset, src.byteLength);
if (src.toString('latin1', F, F + 8) !== 'TSSCN001') throw new Error('bad scene magic');
const K = sv.getUint32(F + 8, true);
if (sv.getUint32(F + 12, true) !== T) throw new Error('tile count mismatch');
const tableOffset = sv.getUint32(28, true);
const H = F + 16 + K * T * 4;

const payload: Uint8Array[] = [];
const newV: number[] = [];
const verify = { checked: 0, triSetMismatch: 0, octMismatch: 0, maxPosErrLattice: 0, vcountChanged: 0, vcountGrowth: 0, maxVcount: 0 };
for (const t of set.tiles) {
  const c0 = base.c0(t);
  if (codec === 'c0') {
    payload.push(c0);
    newV.push(t.vcount);
  } else if (codec === 'c1') {
    payload.push(deflateRaw(c0));
    newV.push(t.vcount);
  } else if (codec === 'c3') {
    const raw = decodeC0(c0, t);
    const d = await encodeDraco(raw, { speed: 5, normals: 'generic', method: 'edgebreaker' });
    const back = await decodeDraco(d, 'generic');
    payload.push(d);
    newV.push(back.vcount);
    verify.checked++;
    if (back.tcount !== t.tcount) throw new Error(`tile ${t.index}: triangle count ${back.tcount} != ${t.tcount}`);
    if (back.vcount !== t.vcount) {
      verify.vcountChanged++;
      verify.vcountGrowth += back.vcount - t.vcount;
    }
    verify.maxVcount = Math.max(verify.maxVcount, back.vcount);
    const key = (vb: Uint8Array, i: number) => `${vb[i * 8]},${vb[i * 8 + 1]},${vb[i * 8 + 2]},${vb[i * 8 + 3]},${vb[i * 8 + 4]},${vb[i * 8 + 5]}`;
    const tris = (vb: Uint8Array, idx: ArrayLike<number>, n: number) => {
      const out: string[] = [];
      for (let f = 0; f < n; f++) {
        const k = [key(vb, idx[f * 3]), key(vb, idx[f * 3 + 1]), key(vb, idx[f * 3 + 2])];
        const m = k.indexOf([...k].sort()[0]);
        out.push(`${k[m]}|${k[(m + 1) % 3]}|${k[(m + 2) % 3]}`);
      }
      return out.sort().join('\n');
    };
    if (tris(raw.vb, raw.idx, raw.tcount) !== tris(back.vb, back.idx, back.tcount)) verify.triSetMismatch++;
    const octOf = (vb: Uint8Array, n: number) => {
      const m = new Map<string, string>();
      for (let i = 0; i < n; i++) m.set(key(vb, i), `${vb[i * 8 + 6]},${vb[i * 8 + 7]}`);
      return m;
    };
    const a = octOf(raw.vb, raw.vcount);
    const b = octOf(back.vb, back.vcount);
    for (const [k, v] of a) if (b.get(k) !== v) verify.octMismatch++;
  } else throw new Error(`unknown codec ${codec}`);
}
const codecId = { c0: 0, c1: 1, c3: 3 }[codec]!;
const lens = payload.map((p) => p.length);
const slotVerts = Math.max(...newV);

const records: { copy: number; tile: number; off: number }[] = [];
for (let c = 0; c < K; c++) for (let t = 0; t < T; t++) records.push({ copy: c, tile: t, off: sv.getUint32(F + 16 + (c * T + t) * 4, true) });
records.sort((a, b) => a.off - b.off);
let cursor = H;
const offsets = new Uint32Array(K * T);
for (const r of records) {
  offsets[r.copy * T + r.tile] = cursor;
  cursor += lens[r.tile];
}
const file = Buffer.alloc(cursor);
src.copy(file, 0, 0, F);
const fv = new DataView(file.buffer, file.byteOffset, file.byteLength);
fv.setUint32(32, cursor, true);
fv.setUint32(72, slotVerts, true);
fv.setUint32(88, codecId, true);
set.tiles.forEach((t, i) => {
  const e = tableOffset + i * 32;
  fv.setUint32(e + 4, lens[i], true);
  fv.setUint32(e + 12, newV[i] | (t.tcount << 16), true);
});
file.write('TSSCN001', F, 'latin1');
fv.setUint32(F + 8, K, true);
fv.setUint32(F + 12, T, true);
Buffer.from(offsets.buffer).copy(file, F + 16);
for (const r of records) file.set(payload[r.tile], offsets[r.copy * T + r.tile]);
const out = join(work, `scene-${short}-${orderName}-${codec}.bin`);
writeFileSync(out, file);
const tileTotal = lens.reduce((a, b) => a + b, 0);
const refTotal = set.tiles.reduce((a, t) => a + t.length, 0);
console.log(JSON.stringify({ out, codec, K, T, frontMatter: F, indexBytes: K * T * 4, fileBytes: cursor, tileBytesPerCopy: tileTotal, c0TileBytesPerCopy: refTotal, ratio: tileTotal / refTotal, slotVertsC0: set.slotVerts, slotVerts, buildMs: Math.round(performance.now() - t0), verify }));
