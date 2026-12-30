import { loadBase, decodeC0, deflateRaw } from './lib';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
const asset = process.argv[2] ?? 'coast_rocks_01';
const base = await loadBase(asset);
const tiles = base.set.tiles.filter((_, i) => i % 12 === 0);
const s: Record<string, number> = {};
const add = (k: string, v: number) => (s[k] = (s[k] ?? 0) + v);
for (const t of tiles) {
  const raw = decodeC0(base.c0(t), t);
  const n = raw.vcount;
  const noNormal = new Uint8Array(raw.vb); for (let i = 0; i < n; i++) { noNormal[i*8+6] = 0; noNormal[i*8+7] = 0; }
  add('verts', n);
  add('vertex part c0', t.vbytes);
  add('vertex positions only', MeshoptEncoder.encodeVertexBuffer(noNormal, n, 8).length);
  add('vertex part deflate', deflateRaw(base.c0(t).subarray(0, t.vbytes)).length);
  // planar split: positions 6B stride + oct 2B stride separately
  const p = new Uint8Array(n * 8), o = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { p.set(raw.vb.subarray(i*8, i*8+6), i*8); o.set(raw.vb.subarray(i*8+6, i*8+8), i*4); }
  add('split pos meshopt', MeshoptEncoder.encodeVertexBuffer(p, n, 8).length);
  add('split oct meshopt', MeshoptEncoder.encodeVertexBuffer(o, n, 4).length);
  add('split oct raw', n*2);
  add('split oct deflate', deflateRaw(o).length);
  add('idx part', base.c0(t).length - t.vbytes);
  add('tris', t.tcount);
}
for (const [k, v] of Object.entries(s)) console.log(k.padEnd(26), v, (v / s.verts).toFixed(3), 'per vert');
