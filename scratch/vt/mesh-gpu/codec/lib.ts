// Tile codec library for the codec experiment: reads the C0 tile payloads and encodes the other codecs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync, brotliCompressSync, constants } from 'node:zlib';
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
import { parseFirstBlock, type Tile, type Tileset } from '../../geo/runtime/format';

const draco3d = require('draco3d');
export const work = join(import.meta.dir, '..', '..', 'work');

export interface Base {
  set: Tileset;
  archive: Buffer;
  c0: (t: Tile) => Uint8Array;
}
export async function loadBase(asset: string): Promise<Base> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const dir = join(work, asset === 'coast_rocks_01' ? 'tiles64' : `tiles64-${asset}`);
  const files = readdirSync(dir).filter((f) => /^c\d+\.bin$/.test(f)).sort((a, b) => Number(a.slice(1, -4)) - Number(b.slice(1, -4)));
  const archive = Buffer.concat(files.map((f) => readFileSync(join(dir, f))));
  const set = parseFirstBlock(archive.buffer.slice(archive.byteOffset, archive.byteOffset + 65536) as ArrayBuffer);
  return { set, archive, c0: (t) => archive.subarray(t.offset, t.offset + t.length) };
}

export interface Raw {
  vb: Uint8Array;
  idx: Uint16Array;
  vcount: number;
  tcount: number;
}
export function decodeC0(bytes: Uint8Array, t: { vcount: number; tcount: number; vbytes: number }): Raw {
  const vb = new Uint8Array(t.vcount * 8);
  MeshoptDecoder.decodeVertexBuffer(vb, t.vcount, 8, bytes.subarray(0, t.vbytes));
  const raw = new Uint8Array(t.tcount * 6);
  MeshoptDecoder.decodeIndexBuffer(raw, t.tcount * 3, 2, bytes.subarray(t.vbytes));
  return { vb, idx: new Uint16Array(raw.buffer), vcount: t.vcount, tcount: t.tcount };
}

export const deflateRaw = (b: Uint8Array) => new Uint8Array(deflateRawSync(b, { level: 9, memLevel: 9 }));
export const brotli = (b: Uint8Array) => new Uint8Array(brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }));

export interface DracoOpts {
  speed: number;
  normals: 'generic' | 'native8';
  method: 'edgebreaker' | 'sequential';
  posBits?: number;
}
let enc: any;
export async function dracoEncoder() {
  enc ??= await draco3d.createEncoderModule({});
  return enc;
}
export async function encodeDraco(raw: Raw, o: DracoOpts): Promise<Uint8Array> {
  const m = await dracoEncoder();
  const mb = new m.MeshBuilder();
  const mesh = new m.Mesh();
  const e = new m.Encoder();
  const n = raw.vcount;
  const faces = Uint32Array.from(raw.idx);
  mb.AddFacesToMesh(mesh, raw.tcount, faces);
  const dv = new DataView(raw.vb.buffer, raw.vb.byteOffset, raw.vb.byteLength);
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = dv.getUint16(i * 8 + k * 2, true);
  mb.AddFloatAttributeToMesh(mesh, m.POSITION, n, 3, pos);
  if (o.normals === 'generic') {
    const oct = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) {
      oct[i * 2] = raw.vb[i * 8 + 6];
      oct[i * 2 + 1] = raw.vb[i * 8 + 7];
    }
    mb.AddUInt8Attribute(mesh, m.GENERIC, n, 2, oct);
  } else {
    const nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const ex = (raw.vb[i * 8 + 6] / 127.5) - 1;
      const ey = (raw.vb[i * 8 + 7] / 127.5) - 1;
      let nx = ex, ny = ey, nz = 1 - Math.abs(ex) - Math.abs(ey);
      if (nz < 0) {
        const tx = (1 - Math.abs(ny)) * (nx >= 0 ? 1 : -1);
        const ty = (1 - Math.abs(nx)) * (ny >= 0 ? 1 : -1);
        nx = tx;
        ny = ty;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[i * 3] = nx / l;
      nor[i * 3 + 1] = ny / l;
      nor[i * 3 + 2] = nz / l;
    }
    mb.AddFloatAttributeToMesh(mesh, m.NORMAL, n, 3, nor);
    e.SetAttributeQuantization(m.NORMAL, 8);
  }
  e.SetSpeedOptions(o.speed, o.speed);
  e.SetEncodingMethod(o.method === 'edgebreaker' ? m.MESH_EDGEBREAKER_ENCODING : m.MESH_SEQUENTIAL_ENCODING);
  e.SetAttributeExplicitQuantization(m.POSITION, o.posBits ?? 16, 3, [0, 0, 0], 65535);
  const out = new m.DracoInt8Array();
  const len = e.EncodeMeshToDracoBuffer(mesh, out);
  if (len <= 0) throw new Error('draco encode failed');
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = out.GetValue(i) & 255;
  m.destroy(out);
  m.destroy(e);
  m.destroy(mb);
  m.destroy(mesh);
  return bytes;
}

let dec: any;
export async function decodeDraco(bytes: Uint8Array, normals: 'generic' | 'native8'): Promise<{ vb: Uint8Array; idx: Uint32Array; vcount: number; tcount: number }> {
  dec ??= await draco3d.createDecoderModule({});
  const m = dec;
  const d = new m.Decoder();
  const buf = new m.DecoderBuffer();
  buf.Init(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length), bytes.length);
  const mesh = new m.Mesh();
  const st = d.DecodeBufferToMesh(buf, mesh);
  if (!st.ok()) throw new Error(st.error_msg());
  const n = mesh.num_points();
  const nf = mesh.num_faces();
  const posAttr = d.GetAttributeByUniqueId(mesh, 0);
  const posArr = new m.DracoFloat32Array();
  d.GetAttributeFloatForAllPoints(mesh, posAttr, posArr);
  const vb = new Uint8Array(n * 8);
  const dv = new DataView(vb.buffer);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dv.setUint16(i * 8 + k * 2, Math.round(posArr.GetValue(i * 3 + k)), true);
  if (normals === 'generic') {
    const octAttr = d.GetAttributeByUniqueId(mesh, 1);
    const octArr = new m.DracoUInt8Array();
    d.GetAttributeUInt8ForAllPoints(mesh, octAttr, octArr);
    for (let i = 0; i < n; i++) {
      vb[i * 8 + 6] = octArr.GetValue(i * 2);
      vb[i * 8 + 7] = octArr.GetValue(i * 2 + 1);
    }
    m.destroy(octArr);
  }
  const ia = new m.DracoInt32Array();
  const idx = new Uint32Array(nf * 3);
  for (let f = 0; f < nf; f++) {
    d.GetFaceFromMesh(mesh, f, ia);
    idx[f * 3] = ia.GetValue(0);
    idx[f * 3 + 1] = ia.GetValue(1);
    idx[f * 3 + 2] = ia.GetValue(2);
  }
  m.destroy(ia);
  m.destroy(posArr);
  m.destroy(mesh);
  m.destroy(buf);
  m.destroy(d);
  return { vb, idx, vcount: n, tcount: nf };
}
