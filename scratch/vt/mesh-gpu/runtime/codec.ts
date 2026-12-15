// Tile payload decoders shared by the main thread and the decode workers.
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';

export const CODEC_C0 = 0;
export const CODEC_C1 = 1;
export const CODEC_C3 = 3;

export interface TileShape {
  vcount: number;
  tcount: number;
  vbytes: number;
}
export interface Decoded {
  vertices: Uint8Array;
  indices: Uint16Array;
  ms: number;
}

export async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function decodeMeshopt(bytes: Uint8Array, t: TileShape): Decoded {
  const t0 = performance.now();
  const vertices = new Uint8Array(t.vcount * 8);
  MeshoptDecoder.decodeVertexBuffer(vertices, t.vcount, 8, bytes.subarray(0, t.vbytes));
  const raw = new Uint8Array(t.tcount * 6);
  MeshoptDecoder.decodeIndexBuffer(raw, t.tcount * 3, 2, bytes.subarray(t.vbytes));
  return { vertices, indices: new Uint16Array(raw.buffer), ms: performance.now() - t0 };
}

export interface DracoState {
  m: any;
  decoder: any;
  buffer: any;
  mesh: any;
  ptr: number;
  ptrBytes: number;
}
export async function loadDraco(wasmUrl: string): Promise<DracoState> {
  const wasmBinary = await (await fetch(wasmUrl, { cache: 'no-store' })).arrayBuffer();
  const factory = (globalThis as any).DracoDecoderModule;
  const m: any = await new Promise((resolve) => {
    factory({ wasmBinary }).then((mod: any) => {
      delete mod.then;
      resolve(mod);
    });
  });
  const ptrBytes = 1 << 17;
  return { m, decoder: new m.Decoder(), buffer: new m.DecoderBuffer(), mesh: null, ptr: m._malloc(ptrBytes), ptrBytes };
}

export function decodeDracoTile(s: DracoState, bytes: Uint8Array): Decoded & { vcount: number } {
  const t0 = performance.now();
  const { m, decoder, buffer } = s;
  const mesh = new m.Mesh();
  buffer.Init(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length), bytes.length);
  const status = decoder.DecodeBufferToMesh(buffer, mesh);
  if (!status.ok()) throw new Error(status.error_msg());
  const n = mesh.num_points();
  const nf = mesh.num_faces();
  const pos = decoder.GetAttributeByUniqueId(mesh, 0);
  const oct = decoder.GetAttributeByUniqueId(mesh, 1);
  const vertices = new Uint8Array(n * 8);
  const dv = new DataView(vertices.buffer);
  decoder.GetAttributeDataArrayForAllPoints(mesh, pos, m.DT_FLOAT32, n * 12, s.ptr);
  const f = new Float32Array(m.HEAPF32.buffer, s.ptr, n * 3);
  for (let i = 0; i < n; i++) {
    dv.setUint16(i * 8, f[i * 3], true);
    dv.setUint16(i * 8 + 2, f[i * 3 + 1], true);
    dv.setUint16(i * 8 + 4, f[i * 3 + 2], true);
  }
  decoder.GetAttributeDataArrayForAllPoints(mesh, oct, m.DT_UINT8, n * 2, s.ptr);
  const o = new Uint8Array(m.HEAPU8.buffer, s.ptr, n * 2);
  for (let i = 0; i < n; i++) {
    vertices[i * 8 + 6] = o[i * 2];
    vertices[i * 8 + 7] = o[i * 2 + 1];
  }
  decoder.GetTrianglesUInt16Array(mesh, nf * 6, s.ptr);
  const indices = new Uint16Array(nf * 3);
  indices.set(new Uint16Array(m.HEAPU16.buffer, s.ptr, nf * 3));
  m.destroy(mesh);
  return { vertices, indices, ms: performance.now() - t0, vcount: n };
}

export async function decodePayload(codec: number, bytes: Uint8Array, t: TileShape, draco: DracoState | null): Promise<Decoded> {
  if (codec === CODEC_C3) return decodeDracoTile(draco!, bytes);
  const t0 = performance.now();
  const body = codec === CODEC_C1 ? await inflateRaw(bytes) : bytes;
  const d = decodeMeshopt(body, t);
  return { ...d, ms: performance.now() - t0 };
}
