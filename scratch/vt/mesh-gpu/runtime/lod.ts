import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { type Pose, type Vec3, boxInFrustum, distanceToBox, type Frame } from '../../geo/runtime/camera';
import { selectCut } from '../../geo/runtime/cut';
import { parseFirstBlock, type Tile, type Tileset } from '../../geo/runtime/format';
import { type Setup, type DrawItem, Planner, bindGroupFor, bounds, nextFrame, renderFrame } from './gpu';
import { makeSceneFrame, localFrame, worldBox, farPlane, type Placement } from './scene';
import { KEY, MultiLoader, type LoaderConfig, type Want } from './loader';
import { CODEC_C0, CODEC_C1, CODEC_C3, type Decoded } from './codec';
import { TileDecoder, type DecodeConfig } from './tile-decoder';

export { KEY };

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

  decodeRecs: { ms: number; bytesIn: number }[] = [];
  upload(copy: number, tile: Tile, payload: Uint8Array | Decoded, frame: number, sync?: (b: Uint8Array) => Decoded) {
    if (this.slotOf.has(copy * KEY + tile.index)) return true;
    if (this.free.length === 0 && !this.evict(frame)) return false;
    const slot = this.free.pop()!;
    const t0 = performance.now();
    let vertices: Uint8Array;
    let short: Uint16Array;
    if (payload instanceof Uint8Array && !sync) {
      vertices = new Uint8Array(tile.vcount * 8);
      MeshoptDecoder.decodeVertexBuffer(vertices, tile.vcount, 8, payload.subarray(0, tile.vbytes));
      const raw = new Uint8Array(tile.tcount * 3 * 2);
      MeshoptDecoder.decodeIndexBuffer(raw, tile.tcount * 3, 2, payload.subarray(tile.vbytes));
      short = new Uint16Array(raw.buffer);
    } else {
      const d = payload instanceof Uint8Array ? sync!(payload) : payload;
      vertices = d.vertices;
      short = d.indices;
    }
    if (vertices.length / 8 > this.set.slotVerts) throw new Error(`tile ${tile.index}: ${vertices.length / 8} vertices exceed the slot of ${this.set.slotVerts}`);
    const indices = new Uint32Array(short.length);
    const base = slot * this.set.slotVerts;
    for (let i = 0; i < short.length; i++) indices[i] = short[i] + base;
    const t1 = performance.now();
    this.s.device.queue.writeBuffer(this.vertexBuffer, slot * this.set.slotVerts * 8, vertices);
    this.s.device.queue.writeBuffer(this.indexBuffer, slot * this.set.slotTris * 12, indices);
    const t2 = performance.now();
    if (payload instanceof Uint8Array) {
      this.decodeMs += t1 - t0;
      this.decodeRecs.push({ ms: t1 - t0, bytesIn: payload.length });
    }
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
  decMs: number;
  cbMs: number;
}

export interface LodConfig {
  thr: number;
  k: number;
  horizon: number;
  horizons: number[];
  loader: LoaderConfig;
  uploadsPerFrame: number;
  uploadMsCap: number;
  poolBytes: number;
  tint: number;
  bootBytes: number;
  decode: DecodeConfig;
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
  frontMatter = 0;
  indexBytes = 0;
  bootBytes = 0;
  readonly sceneMode: boolean;
  readonly tileMode: boolean;
  readonly frontKey: number;
  readonly dec: TileDecoder;
  codec = CODEC_C0;
  bootFetchMs = 0;
  wantedKeys = new Map<number, { copy: number; tile: Tile }>();
  readonly tileWant = new Map<number, { wantedAt: number; needAt: number | null }>();
  readonly tileRecs: { copy: number; level: number; chunk: number; wantedAt: number; needAt: number | null; uploadedAt: number }[] = [];
  constructor(
    private s: Setup,
    private placements: Placement[],
    readonly cfg: LodConfig,
    private planner: Planner,
    private now: () => number,
  ) {
    this.loader = new MultiLoader(cfg.loader);
    this.dec = new TileDecoder(cfg.decode);
    this.loader.onChunk = (key) => this.eager(key);
    this.sceneMode = cfg.loader.batch === 'scene';
    this.tileMode = cfg.loader.batch === 'tiles' || this.sceneMode;
    this.frontKey = this.tileMode ? KEY - 1 : 0;
    this.ready = placements.map(() => false);
  }

  async boot() {
    const reference = this.dec.plan === 'sync' && this.cfg.decode.codec === CODEC_C0;
    if (reference) await MeshoptDecoder.ready;
    const initDone = reference ? Promise.resolve() : this.dec.init();
    const bootRange = this.cfg.bootBytes;
    const fetchStart = performance.now();
    const first = this.sceneMode
      ? await (await fetch('/scene.bin?boot=1', { cache: 'no-store', headers: { Range: `bytes=0-${bootRange - 1}` } })).arrayBuffer()
      : await (await fetch('/lod/0/c0.bin', { cache: 'no-store' })).arrayBuffer();
    this.bootFetchMs = performance.now() - fetchStart;
    await initDone;
    this.loader.requests++;
    this.loader.bytesFetched += first.byteLength;
    this.set = parseFirstBlock(first.slice(0));
    const firstBytes = new Uint8Array(first);
    this.bootBytes = first.byteLength;
    if (this.sceneMode) {
      const front = Math.min(...this.set.tiles.map((t) => t.offset));
      const view = new DataView(first);
      if (new TextDecoder().decode(firstBytes.subarray(front, front + 8)) !== 'TSSCN001') throw new Error('bad scene magic');
      this.codec = new DataView(first).getUint32(88, true);
      if (this.codec !== this.cfg.decode.codec) throw new Error(`scene codec ${this.codec} differs from the requested codec ${this.cfg.decode.codec}`);
      const K = view.getUint32(front + 8, true);
      const T = view.getUint32(front + 12, true);
      this.indexBytes = K * T * 4 + 16;
      if (front + this.indexBytes > first.byteLength) throw new Error(`scene index ${front + this.indexBytes} exceeds boot read ${first.byteLength}`);
      const records: { key: number; off: number; len: number }[] = [];
      for (let c = 0; c < K; c++)
        for (let t = 0; t < T; t++) records.push({ key: c * KEY + t, off: view.getUint32(front + 16 + (c * T + t) * 4, true), len: this.set.tiles[t].length });
      records.sort((a, b) => a.off - b.off);
      this.loader.sceneKeys = records.map((r) => r.key);
      this.loader.sceneOff = records.map((r) => r.off);
      this.loader.sceneLen = records.map((r) => r.len);
      records.forEach((r, i) => this.loader.sceneRank.set(r.key, i));
      for (const r of records) if (r.off + r.len <= first.byteLength) this.loader.chunks.set(r.key, firstBytes.subarray(r.off, r.off + r.len));
      this.loader.chunks.set(this.frontKey, firstBytes.subarray(0, front));
      for (let c = 0; c < this.ready.length; c++) this.ready[c] = true;
    } else if (this.tileMode) {
      this.loader.chunks.set(this.frontKey, firstBytes.subarray(0, Math.min(...this.set.tiles.map((t) => t.offset))));
      for (const t of this.set.tiles) if (t.offset + t.length <= this.set.chunkBytes) this.loader.chunks.set(t.index, firstBytes.subarray(t.offset, t.offset + t.length));
    } else this.loader.chunks.set(0, firstBytes);
    this.ready[0] = true;
    this.loader.chunkBytes = this.set.chunkBytes;
    this.loader.nChunks = Math.ceil(this.set.fileSize / this.set.chunkBytes);
    this.frontMatter = Math.min(...this.set.tiles.map((t) => t.offset));
    bounds.min = [...this.set.boundsMin, 0];
    bounds.step = [...this.set.boundsStep, 0];
    this.pool = new MultiPool(this.s, this.set, this.cfg.poolBytes);
    this.bind = bindGroupFor(this.s, this.pool.vertexBuffer, this.pool.indexBuffer);
    for (const p of this.placements) this.wbox.push(worldBox(p, this.set.root.lo, this.set.root.hi));
  }

  eager(key: number) {
    if (this.dec.plan === 'sync') return;
    const w = this.wantedKeys.get(key);
    if (!w) return;
    const bytes = this.loader.slice(w.copy, w.tile.index, 0, w.tile.length);
    if (bytes) this.dec.request(key, bytes, w.tile);
  }

  private lastDec = 0;
  private lastCb = 0;

  step(frame: Frame, predicted: Frame[], fno: number): LodFrame {
    const t0 = performance.now();
    for (let c = 0; c < this.ready.length; c++) if (!this.ready[c] && this.loader.chunks.has(c * KEY + this.frontKey)) this.ready[c] = true;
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
          wants.push({ key: c * KEY + this.frontKey, copy: c, chunk: 0, offset: 0, length: this.frontMatter, cls, level: -1, distance: distanceToBox(f.eye, box.lo, box.hi) });
          if (cls === 0) unready++;
          continue;
        }
        const lf = localFrame(f, this.placements[c]) as unknown as Frame;
        const cut = selectCut(root, lf, this.cfg.thr, (t) => this.pool.resident(c, t));
        if (cls === 0) {
          visibleCopies++;
          if (cut.fallback) fallback = true;
          if (this.sceneMode && cut.draw.some((t) => !this.pool.resident(c, t))) {
            fallback = true;
            unready++;
          }
          cuts.push({ copy: c, draw: cut.draw });
        }
        const absent = cut.draw.filter((t) => !this.pool.resident(c, t)).map((t) => ({ tile: t, distance: distanceToBox(f.eye, t.lo, t.hi) }));
        for (const m of [...absent, ...cut.missing]) {
          const key = c * KEY + m.tile.index;
          if (cls >= 1 && seen.has(key)) continue;
          seen.add(key);
          uploads.push({ copy: c, tile: m.tile, cls, distance: m.distance });
          const id = this.tileMode ? m.tile.index : m.tile.chunk;
          if (!this.loader.chunks.has(c * KEY + id)) wants.push({ key: c * KEY + id, copy: c, chunk: id, offset: m.tile.offset, length: m.tile.length, cls, level: m.tile.level, distance: m.distance });
        }
      }
    };
    consider(frame, 0);
    predicted.forEach((f, i) => consider(f, 1 + i));
    if (unready > 0) fallback = true;
    this.loader.want(wants);
    const t1 = performance.now();

    uploads.sort((a, b) => a.cls - b.cls || a.tile.level - b.tile.level || a.distance - b.distance);
    const tNow = performance.now();
    const current = new Set<number>();
    this.wantedKeys = new Map();
    for (const u of uploads) {
      const key = u.copy * KEY + u.tile.index;
      current.add(key);
      this.wantedKeys.set(key, { copy: u.copy, tile: u.tile });
      const prev = this.tileWant.get(key);
      if (!prev) this.tileWant.set(key, { wantedAt: tNow, needAt: u.cls === 0 ? tNow : null });
      else if (u.cls === 0 && prev.needAt === null) prev.needAt = tNow;
    }
    for (const key of [...this.tileWant.keys()]) if (!current.has(key)) this.tileWant.delete(key);
    if (this.dec.plan !== 'sync') this.dec.retain(current);
    let done = 0;
    for (const u of uploads) {
      if (done >= this.cfg.uploadsPerFrame || performance.now() - t1 > this.cfg.uploadMsCap) break;
      const bytes = this.tileMode ? this.loader.slice(u.copy, u.tile.index, 0, u.tile.length) : this.loader.slice(u.copy, u.tile.chunk, u.tile.offset - u.tile.chunk * this.set.chunkBytes, u.tile.length);
      if (!bytes) continue;
      const key = u.copy * KEY + u.tile.index;
      let payload: Uint8Array | Decoded = bytes;
      let sync: ((b: Uint8Array) => Decoded) | undefined;
      if (this.dec.plan === 'sync') {
        if (this.codec === CODEC_C3) sync = (b) => this.dec.decodeSync(b);
      } else {
        if (!this.dec.request(key, bytes, u.tile)) continue;
        const r = this.dec.take(key);
        if (!r) continue;
        payload = r;
      }
      const already = this.pool.resident(u.copy, u.tile);
      if (this.pool.upload(u.copy, u.tile, payload, fno, sync)) {
        done++;
        this.dec.done(key);
        const w = this.tileWant.get(key);
        if (w && !already) this.tileRecs.push({ copy: u.copy, level: u.tile.level, chunk: this.tileMode ? u.tile.index : u.tile.chunk, wantedAt: w.wantedAt, needAt: w.needAt, uploadedAt: performance.now() });
        this.tileWant.delete(key);
      }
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
    const decMs = this.pool.decodeMs - this.lastDec;
    const cbMs = this.dec.cbMs - this.lastCb;
    this.lastDec = this.pool.decodeMs;
    this.lastCb = this.dec.cbMs;
    return { ...res, fallback, unready, visibleCopies, selMs: t1 - t0, upMs: t2 - t1, encMs: t3 - t2, uploads: done, decMs, cbMs };
  }

  predictedFrames(pose: Pose, t: number, far: number): Frame[] {
    const prev = this.prev;
    this.prev = { pose, t };
    if (!prev) return [];
    const dt = Math.max(1, t - prev.t);
    const ahead = (a: Vec3, p: Vec3, k: number): Vec3 => [a[0] + (a[0] - p[0]) * k, a[1] + (a[1] - p[1]) * k, a[2] + (a[2] - p[2]) * k];
    return this.cfg.horizons.map((h) => {
      const k = h / dt;
      return makeSceneFrame({ eye: ahead(pose.eye, prev.pose.eye, k), target: ahead(pose.target, prev.pose.target, k) }, this.s.width, this.s.height, far);
    });
  }
}

export { nextFrame, makeSceneFrame, farPlane };
