import { type Setup, type DrawItem, Planner, bindGroupFor, bounds, nextFrame, renderFrame, summary } from './gpu';
import { makeSceneFrame, scenePose, farPlane, type Placement } from './scene';
import { type Vec3 } from '../../geo/runtime/camera';

interface Layout {
  count: number;
  positionOffset: number;
  normalOffset: number;
  indexOffset: number;
  indexCount: number;
  min: number[];
  max: number[];
}

const parseLayout = (gltf: any): Layout => {
  const a = gltf.accessors;
  const v = gltf.bufferViews;
  const prim = gltf.meshes[0].primitives[0];
  const pos = a[prim.attributes.POSITION];
  const nor = a[prim.attributes.NORMAL];
  const idx = a[prim.indices];
  return {
    count: pos.count,
    positionOffset: v[pos.bufferView].byteOffset,
    normalOffset: v[nor.bufferView].byteOffset,
    indexOffset: v[idx.bufferView].byteOffset,
    indexCount: idx.count,
    min: pos.min,
    max: pos.max,
  };
};

const octByte = (e: number) => Math.max(0, Math.min(255, Math.round((e + 1) * 127.5)));

export function packVertices(buffer: ArrayBuffer, layout: Layout): Uint32Array {
  const n = layout.count;
  const pos = new Float32Array(buffer, layout.positionOffset, n * 3);
  const nor = new Float32Array(buffer, layout.normalOffset, n * 3);
  const out = new Uint32Array(n * 2);
  const step = [0, 1, 2].map((k) => (layout.max[k] - layout.min[k]) / 65535);
  for (let v = 0; v < n; v++) {
    const qx = Math.round((pos[v * 3] - layout.min[0]) / step[0]);
    const qy = Math.round((pos[v * 3 + 1] - layout.min[1]) / step[1]);
    const qz = Math.round((pos[v * 3 + 2] - layout.min[2]) / step[2]);
    let nx = nor[v * 3];
    let ny = nor[v * 3 + 1];
    const nz = nor[v * 3 + 2];
    const inv = 1 / (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1);
    nx *= inv;
    ny *= inv;
    let ex = nx;
    let ey = ny;
    if (nz * inv < 0) {
      ex = (1 - Math.abs(ny)) * (nx >= 0 ? 1 : -1);
      ey = (1 - Math.abs(nx)) * (ny >= 0 ? 1 : -1);
    }
    out[v * 2] = (qx | (qy << 16)) >>> 0;
    out[v * 2 + 1] = ((qz | ((octByte(ex) | (octByte(ey) << 8)) << 16)) >>> 0);
  }
  return out;
}

export interface FullLoad {
  items: DrawItem[];
  fetchedBytes: number;
  requests: number;
  parseMs: number;
  uploadMs: number;
  uploadDoneMs: number;
  uploadBytes: number;
  perCopy: { fetchMs: number; parseMs: number; uploadMs: number; doneMs: number }[];
  loadedAtMs: number;
}

export async function loadFull(s: Setup, k: number, concurrency: number, now: () => number): Promise<FullLoad> {
  const out: FullLoad = { items: new Array(k), fetchedBytes: 0, requests: 0, parseMs: 0, uploadMs: 0, uploadDoneMs: 0, uploadBytes: 0, perCopy: new Array(k), loadedAtMs: 0 };
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= k) return;
      const f0 = now();
      const gltfBytes = await (await fetch(`/full/${i}/mesh.gltf`, { cache: 'no-store' })).arrayBuffer();
      out.requests++;
      const layout = parseLayout(JSON.parse(new TextDecoder().decode(gltfBytes)));
      const bin = await (await fetch(`/full/${i}/mesh.bin`, { cache: 'no-store' })).arrayBuffer();
      out.requests++;
      out.fetchedBytes += gltfBytes.byteLength + bin.byteLength;
      const f1 = now();
      const p0 = performance.now();
      const vertices = packVertices(bin, layout);
      const indices = new Uint32Array(bin, layout.indexOffset, layout.indexCount);
      const parse = performance.now() - p0;
      const vertexBuffer = s.device.createBuffer({ size: vertices.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      const indexBuffer = s.device.createBuffer({ size: indices.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      const u0 = performance.now();
      s.device.queue.writeBuffer(vertexBuffer, 0, vertices);
      s.device.queue.writeBuffer(indexBuffer, 0, indices);
      const upload = performance.now() - u0;
      const d0 = performance.now();
      await s.device.queue.onSubmittedWorkDone();
      const done = performance.now() - d0;
      out.parseMs += parse;
      out.uploadMs += upload;
      out.uploadDoneMs += done;
      out.uploadBytes += vertices.byteLength + indices.byteLength;
      out.perCopy[i] = { fetchMs: f1 - f0, parseMs: parse, uploadMs: upload, doneMs: done };
      out.items[i] = { bind: bindGroupFor(s, vertexBuffer, indexBuffer), firstIndex: 0, tris: layout.indexCount / 3, instance: i };
      if (i === 0) {
        bounds.min = [layout.min[0], layout.min[1], layout.min[2], 0];
        bounds.step = [0, 1, 2].map((q) => (layout.max[q] - layout.min[q]) / 65535).concat([0]);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, k) }, worker));
  out.loadedAtMs = now();
  return out;
}

export interface PathFrame {
  t: number;
  cpuMs: number;
  wallMs: number;
  raf: number;
  frame: number;
  submissions: number;
  tris: number;
  draws: number;
  maxBatchTris: number;
}

export async function runFullPath(s: Setup, load: FullLoad, k: number, placements: Placement[], planner: Planner, durationMs: number, tint: number) {
  const far = farPlane(k);
  const frames: PathFrame[] = [];
  const start = await nextFrame();
  let previous = start;
  const firstFrame = window.__frame;
  for (;;) {
    const t = await nextFrame();
    window.__frame++;
    const u = Math.min(1, (t - start) / durationMs);
    const c0 = performance.now();
    const frame = makeSceneFrame(scenePose(u, k), s.width, s.height, far);
    const res = renderFrame(s, planner, load.items, frame.viewProj, tint);
    const cpu = performance.now() - c0;
    await s.device.queue.onSubmittedWorkDone();
    const wall = performance.now() - c0;
    frames.push({ t: t - start, cpuMs: cpu, wallMs: wall, raf: t - previous, frame: window.__frame, ...res });
    previous = t;
    if (u >= 1) break;
  }
  return { frames, firstFrame };
}

export async function stillFull(s: Setup, load: FullLoad, k: number, planner: Planner, u: number, tint: number) {
  await nextFrame();
  window.__frame++;
  const frame = makeSceneFrame(scenePose(u, k), s.width, s.height, farPlane(k));
  renderFrame(s, planner, load.items, frame.viewProj, tint);
  await s.device.queue.onSubmittedWorkDone();
}

export const unused: Vec3 | null = null;
export { summary };
