// Open-edge check of random mixed-level cuts (the check of build-tiles.mjs), on the decoded payload of C0, C1 and C3, edges keyed by lattice position.
import { loadBase, decodeC0, deflateRaw, encodeDraco, decodeDraco } from './lib';
import type { Tile } from '../../geo/runtime/format';
import { inflateRawSync } from 'node:zlib';

const asset = process.argv[2] ?? 'coast_rocks_01';
const base = await loadBase(asset);
const set = base.set;
const mulberry = (a: number) => () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const geo = new Map<string, Map<number, { pos: Float64Array; idx: Uint32Array | Uint16Array }>>();
for (const codec of ['c0', 'c1', 'c3']) {
  const m = new Map<number, { pos: Float64Array; idx: Uint32Array | Uint16Array }>();
  for (const t of set.tiles) {
    const c0 = base.c0(t);
    let vb: Uint8Array;
    let idx: Uint32Array | Uint16Array;
    let n: number;
    if (codec === 'c3') {
      const raw = decodeC0(c0, t);
      const d = await decodeDraco(await encodeDraco(raw, { speed: 5, normals: 'generic', method: 'edgebreaker' }), 'generic');
      vb = d.vb;
      idx = d.idx;
      n = d.vcount;
    } else {
      const bytes = codec === 'c1' ? new Uint8Array(inflateRawSync(Buffer.from(deflateRaw(c0)))) : c0;
      const raw = decodeC0(bytes, t);
      vb = raw.vb;
      idx = raw.idx;
      n = raw.vcount;
    }
    const dv = new DataView(vb.buffer, vb.byteOffset, vb.byteLength);
    const pos = new Float64Array(n);
    for (let i = 0; i < n; i++) pos[i] = dv.getUint16(i * 8, true) + dv.getUint16(i * 8 + 2, true) * 65536 + dv.getUint16(i * 8 + 4, true) * 4294967296;
    m.set(t.index, { pos, idx });
  }
  geo.set(codec, m);
}
const open = (codec: string, picked: Tile[]) => {
  const count = new Map<string, number>();
  for (const t of picked) {
    const { pos, idx } = geo.get(codec)!.get(t.index)!;
    for (let i = 0; i < idx.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = pos[idx[i + k]];
        const b = pos[idx[i + ((k + 1) % 3)]];
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        count.set(key, (count.get(key) ?? 0) + 1);
      }
  }
  let o = 0;
  for (const n of count.values()) if (n === 1) o++;
  return o;
};
const leaves = set.tiles.filter((t) => t.children.length === 0);
const res: Record<string, { full: number; cuts: number[] }> = {};
for (const codec of ['c0', 'c1', 'c3']) {
  const cuts: number[] = [];
  for (let seed = 1; seed <= 20; seed++) {
    const rand = mulberry(seed);
    const stop = 0.15 + 0.7 * rand();
    const picked: Tile[] = [];
    const walk = (node: Tile) => {
      if (node.children.length === 0 || rand() < stop * (node.level === 0 ? 0 : 1)) picked.push(node);
      else for (const k of node.children) walk(k);
    };
    walk(set.root);
    cuts.push(open(codec, picked));
  }
  res[codec] = { full: open(codec, leaves), cuts };
}
console.log(JSON.stringify({ asset, ...res }));
