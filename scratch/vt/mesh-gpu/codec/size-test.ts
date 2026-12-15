import { loadBase, decodeC0, deflateRaw, brotli, encodeDraco, decodeDraco } from './lib';
const asset = process.argv[2] ?? 'coast_rocks_01';
const limit = Number(process.argv[3] ?? 0);
const base = await loadBase(asset);
const tiles = limit ? base.set.tiles.filter((_, i) => i % Math.ceil(base.set.tiles.length / limit) === 0) : base.set.tiles;
const sums: Record<string, number> = {};
const add = (k: string, v: number) => (sums[k] = (sums[k] ?? 0) + v);
let vdiff = 0;
const t0 = performance.now();
for (const t of tiles) {
  const c0 = base.c0(t);
  const raw = decodeC0(c0, t);
  add('c0', c0.length);
  add('raw', raw.vb.length + raw.idx.length * 2);
  add('c0+deflate', deflateRaw(c0).length);
  add('c0+brotli', brotli(c0).length);
  const vOnly = c0.subarray(0, t.vbytes);
  add('c0 vertex part', vOnly.length);
  add('c0 index part', c0.length - vOnly.length);
  for (const [name, o] of [['dracoA gen sp5 eb', { speed: 5, normals: 'generic', method: 'edgebreaker' }], ['dracoA gen sp0 eb', { speed: 0, normals: 'generic', method: 'edgebreaker' }], ['dracoB nat8 sp5 eb', { speed: 5, normals: 'native8', method: 'edgebreaker' }]] as const) {
    const d = await encodeDraco(raw, o);
    add(name, d.length);
    if (name === 'dracoA gen sp5 eb') {
      const back = await decodeDraco(d, 'generic');
      if (back.vcount !== t.vcount) vdiff++;
    }
  }
}
console.log(asset, 'tiles', tiles.length, 'vcount-changed tiles', vdiff, 'ms', (performance.now() - t0).toFixed(0));
for (const [k, v] of Object.entries(sums)) console.log(k.padEnd(24), v, (v / sums.c0).toFixed(3));
