import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { type Pose, type Vec3, boxInFrustum, distanceToBox, type Frame } from '../../geo/runtime/camera';
import { selectCut } from '../../geo/runtime/cut';
import { parseFirstBlock, type Tile, type Tileset } from '../../geo/runtime/format';
import { type Setup, type DrawItem, Planner, bindGroupFor, bounds, nextFrame, renderFrame } from './gpu';
import { makeSceneFrame, localFrame, worldBox, farPlane, type Placement } from './scene';

export const KEY = 4096;

export interface Want {
  key: number;
  copy: number;
  chunk: number;
  cls: number;
  level: number;
  distance: number;
}

const order = (a: Want, b: Want) => a.cls - b.cls || a.level - b.level || a.distance - b.distance;

export class MultiLoader {
  readonly chunks = new Map<number, Uint8Array>();
  readonly flights = new Map<number, { controller: AbortController; start: number }>();
  bytesFetched = 0;
  requests = 0;
  aborted = 0;
  onChunk: () => void = () => {};
  constructor(
    private maxInFlight: number,
    private now: () => number,
  ) {}

  slice(copy: number, chunk: number, local: number, length: number): Uint8Array | null {
    const data = this.chunks.get(copy * KEY + chunk);
    return data ? data.subarray(local, local + length) : null;
  }

  want(list: Want[]) {
    const best = new Map<number, Want>();
    for (const w of list) {
      const prev = best.get(w.key);
      if (!prev || order(w, prev) < 0) best.set(w.key, w);
    }
    for (const [key, flight] of [...this.flights]) {
      if (!best.has(key)) {
        flight.controller.abort();
        this.aborted++;
      }
    }
    const queue = [...best.values()].filter((w) => !this.chunks.has(w.key) && !this.flights.has(w.key)).sort(order);
    for (const w of queue) {
      if (this.flights.size >= this.maxInFlight) break;
      void this.start(w);
    }
  }

  private async start(w: Want) {
    const controller = new AbortController();
    this.flights.set(w.key, { controller, start: this.now() });
    this.requests++;
    try {
      const response = await fetch(`/lod/${w.copy}/c${w.chunk}.bin`, { cache: 'no-store', signal: controller.signal });
      const reader = response.body!.getReader();
      const parts: Uint8Array[] = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        received += value.length;
        this.bytesFetched += value.length;
      }
      const data = new Uint8Array(received);
      let o = 0;
      for (const p of parts) {
        data.set(p, o);
        o += p.length;
      }
      this.chunks.set(w.key, data);
      this.flights.delete(w.key);
      this.onChunk();
    } catch {
      this.flights.delete(w.key);
    }
  }
}

export class MultiPool {
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;
  readonly slots: number;
  readonly slotOf = new Map<number, number>();
  private free: number[] = [];
  private lastUsed = new Map<number, number>();
  evictions = 0;
  decodeMs = 0;
  uploaded = 0;
  uploadBytes = 0;
  uploadMs = 0;
  peakResident = 0;

  constructor(
    private s: Setup,
    private set: Tileset,
    budgetBytes: number,
  ) {
    const slotBytes = set.slotVerts * 8 + set.slotTris * 12;
    this.slots = Math.floor(budgetBytes / slotBytes);
    this.vertexBuffer = s.device.createBuffer({ size: this.slots * set.slotVerts * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.indexBuffer = s.device.createBuffer({ size: this.slots * set.slotTris * 12, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    for (let i = this.slots - 1; i >= 0; i--) this.free.push(i);
  }

  resident = (copy: number, t: Tile) => this.slotOf.has(copy * KEY + t.index);
  touch(copy: number, t: Tile, frame: number) {
    this.lastUsed.set(copy * KEY + t.index, frame);
  }
  firstIndex(copy: number, t: Tile) {
    return this.slotOf.get(copy * KEY + t.index)! * this.set.slotTris * 3;
  }

  private evict(frame: number) {
    let victim = -1;
    let age = -1;
    for (const key of this.slotOf.keys()) {
      const tile = this.set.tiles[key % KEY];
      if (tile.level <= 1) continue;
      const copy = Math.floor(key / KEY);
      if (tile.children.some((c) => this.slotOf.has(copy * KEY + c.index))) continue;
      const a = frame - (this.lastUsed.get(key) ?? 0);
      if (a > age) {
        age = a;
        victim = key;
      }
    }
    if (victim < 0 || age < 2) return false;
    this.free.push(this.slotOf.get(victim)!);
    this.slotOf.delete(victim);
    this.lastUsed.delete(victim);
    this.evictions++;
    return true;
  }

  upload(copy: number, tile: Tile, bytes: Uint8Array, frame: number) {
    if (this.slotOf.has(copy * KEY + tile.index)) return true;
    if (this.free.length === 0 && !this.evict(frame)) return false;
    const slot = this.free.pop()!;
    const t0 = performance.now();
    const vertices = new Uint8Array(tile.vcount * 8);
    MeshoptDecoder.decodeVertexBuffer(vertices, tile.vcount, 8, bytes.subarray(0, tile.vbytes));
    const raw = new Uint8Array(tile.tcount * 3 * 2);
    MeshoptDecoder.decodeIndexBuffer(raw, tile.tcount * 3, 2, bytes.subarray(tile.vbytes));
    const short = new Uint16Array(raw.buffer);
    const indices = new Uint32Array(short.length);
    const base = slot * this.set.slotVerts;
    for (let i = 0; i < short.length; i++) indices[i] = short[i] + base;
    const t1 = performance.now();
    this.s.device.queue.writeBuffer(this.vertexBuffer, slot * this.set.slotVerts * 8, vertices);
    this.s.device.queue.writeBuffer(this.indexBuffer, slot * this.set.slotTris * 12, indices);
    const t2 = performance.now();
    this.decodeMs += t1 - t0;
    this.uploadMs += t2 - t1;
    this.slotOf.set(copy * KEY + tile.index, slot);
    this.lastUsed.set(copy * KEY + tile.index, frame);
    this.uploaded++;
    this.uploadBytes += vertices.length + indices.length * 4;
    this.peakResident = Math.max(this.peakResident, this.slotOf.size);
    return true;
  }
}

export interface LodFrame {
  tris: number;
  draws: number;
  submissions: number;
  maxBatchTris: number;
  fallback: boolean;
  unready: number;
  visibleCopies: number;
  selMs: number;
  upMs: number;
  encMs: number;
  uploads: number;
}

export interface LodConfig {
  thr: number;
  k: number;
  horizon: number;
  uploadsPerFrame: number;
  uploadMsCap: number;
  inflight: number;
  poolBytes: number;
  tint: number;
}

export class Lod {
  set!: Tileset;
  pool!: MultiPool;
  loader: MultiLoader;
  bind!: GPUBindGroup;
  readonly wbox: { lo: Vec3; hi: Vec3 }[] = [];
  readonly ready: boolean[];
  readonly everDrawn = new Set<number>();
  frameNo = 0;
  prev: { pose: Pose; t: number } | null = null;
  firstTileBytes = 0;
  constructor(
    private s: Setup,
    private placements: Placement[],
    readonly cfg: LodConfig,
    private planner: Planner,
    private now: () => number,
  ) {
    this.loader = new MultiLoader(cfg.inflight, now);
    this.ready = placements.map(() => false);
  }

  async boot() {
    await MeshoptDecoder.ready;
    const first = await (await fetch('/lod/0/c0.bin', { cache: 'no-store' })).arrayBuffer();
    this.loader.requests++;
    this.loader.bytesFetched += first.byteLength;
    this.loader.chunks.set(0, new Uint8Array(first));
    this.ready[0] = true;
    this.set = parseFirstBlock(first.slice(0));
    bounds.min = [...this.set.boundsMin, 0];
    bounds.step = [...this.set.boundsStep, 0];
    this.pool = new MultiPool(this.s, this.set, this.cfg.poolBytes);
    this.bind = bindGroupFor(this.s, this.pool.vertexBuffer, this.pool.indexBuffer);
    for (const p of this.placements) this.wbox.push(worldBox(p, this.set.root.lo, this.set.root.hi));
  }

  step(frame: Frame, predicted: Frame | null, fno: number): LodFrame {
    const t0 = performance.now();
    for (let c = 0; c < this.ready.length; c++) if (!this.ready[c] && this.loader.chunks.has(c * KEY)) this.ready[c] = true;
    const root = this.set.root;
    const wants: Want[] = [];
    const uploads: { copy: number; tile: Tile; cls: number; distance: number }[] = [];
    const items: DrawItem[] = [];
    const cuts: { copy: number; draw: Tile[] }[] = [];
    let fallback = false;
    let unready = 0;
    let visibleCopies = 0;
    const seen = new Set<number>();
    const consider = (f: Frame, cls: number) => {
      for (let c = 0; c < this.placements.length; c++) {
        const box = this.wbox[c];
        if (!boxInFrustum(f.planes, box.lo, box.hi)) continue;
        if (!this.ready[c]) {
          wants.push({ key: c * KEY, copy: c, chunk: 0, cls, level: -1, distance: distanceToBox(f.eye, box.lo, box.hi) });
          if (cls === 0) unready++;
          continue;
        }
        const lf = localFrame(f, this.placements[c]) as unknown as Frame;
        const cut = selectCut(root, lf, this.cfg.thr, (t) => this.pool.resident(c, t));
        if (cls === 0) {
          visibleCopies++;
          if (cut.fallback) fallback = true;
          cuts.push({ copy: c, draw: cut.draw });
        }
        const absent = cut.draw.filter((t) => !this.pool.resident(c, t)).map((t) => ({ tile: t, distance: distanceToBox(f.eye, t.lo, t.hi) }));
        for (const m of [...absent, ...cut.missing]) {
          const key = c * KEY + m.tile.index;
          if (cls === 1 && seen.has(key)) continue;
          if (cls === 0) seen.add(key);
          uploads.push({ copy: c, tile: m.tile, cls, distance: m.distance });
          if (!this.loader.chunks.has(c * KEY + m.tile.chunk)) wants.push({ key: c * KEY + m.tile.chunk, copy: c, chunk: m.tile.chunk, cls, level: m.tile.level, distance: m.distance });
        }
      }
    };
    consider(frame, 0);
    if (predicted) consider(predicted, 1);
    if (unready > 0) fallback = true;
    this.loader.want(wants);
    const t1 = performance.now();

    uploads.sort((a, b) => a.cls - b.cls || a.tile.level - b.tile.level || a.distance - b.distance);
    let done = 0;
    for (const u of uploads) {
      if (done >= this.cfg.uploadsPerFrame || performance.now() - t1 > this.cfg.uploadMsCap) break;
      const bytes = this.loader.slice(u.copy, u.tile.chunk, u.tile.offset - u.tile.chunk * this.set.chunkBytes, u.tile.length);
      if (!bytes) continue;
      if (this.pool.upload(u.copy, u.tile, bytes, fno)) done++;
    }
    const t2 = performance.now();

    for (const { copy, draw } of cuts) {
      for (const t of draw) {
        if (!this.pool.resident(copy, t)) continue;
        this.pool.touch(copy, t, fno);
        this.everDrawn.add(copy * KEY + t.index);
        items.push({ bind: this.bind, firstIndex: this.pool.firstIndex(copy, t), tris: t.tcount, instance: (copy | (t.level << 16)) >>> 0 });
      }
    }
    const res = renderFrame(this.s, this.planner, items, frame.viewProj, this.cfg.tint);
    const t3 = performance.now();
    return { ...res, fallback, unready, visibleCopies, selMs: t1 - t0, upMs: t2 - t1, encMs: t3 - t2, uploads: done };
  }

  predictedFrame(pose: Pose, t: number, far: number): Frame | null {
    const prev = this.prev;
    this.prev = { pose, t };
    if (!prev) return null;
    const dt = Math.max(1, t - prev.t);
    const k = this.cfg.horizon / dt;
    const ahead = (a: Vec3, p: Vec3): Vec3 => [a[0] + (a[0] - p[0]) * k, a[1] + (a[1] - p[1]) * k, a[2] + (a[2] - p[2]) * k];
    return makeSceneFrame({ eye: ahead(pose.eye, prev.pose.eye), target: ahead(pose.target, prev.pose.target) }, this.s.width, this.s.height, far);
  }
}

export { nextFrame, makeSceneFrame, farPlane };
