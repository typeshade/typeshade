export const KEY = 4096;

export interface Want {
  key: number;
  copy: number;
  chunk: number;
  offset?: number;
  length?: number;
  cls: number;
  level: number;
  distance: number;
}

export type Batch = 'none' | 'range' | 'group' | 'bundle' | 'tiles';

export interface LoaderConfig {
  maxInFlight: number;
  batch: Batch;
  gap: number;
  maxRun: number;
  group: number;
  bundleN: number;
  kick: number;
  tileBytes: number;
  tileMax: number;
}

export interface ReqRecord {
  id: number;
  batch: Batch;
  keys: number[];
  wanted: number;
  dispatch: number;
  headers: number;
  done: number;
  bytes: number;
  aborted: boolean;
  urlLen: number;
  tiles: number;
}

interface Req {
  rec: ReqRecord;
  controller: AbortController;
  keys: number[];
}

const order = (a: Want, b: Want) => a.cls - b.cls || a.level - b.level || a.distance - b.distance;

export class MultiLoader {
  readonly chunks = new Map<number, Uint8Array>();
  readonly flights = new Map<number, Req>();
  readonly active = new Set<Req>();
  readonly reqs: ReqRecord[] = [];
  readonly firstWanted = new Map<number, number>();
  readonly chunkInfo = new Map<number, { req: number; wantedAt: number; doneAt: number }>();
  readonly samples: { t: number; active: number; queued: number }[] = [];
  bytesFetched = 0;
  requests = 0;
  aborted = 0;
  nChunks = Infinity;
  chunkBytes = 65536;
  onChunk: () => void = () => {};
  private lastBest: Map<number, Want> = new Map();
  private nextId = 1;
  constructor(readonly cfg: LoaderConfig) {}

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
    const t = performance.now();
    for (const key of best.keys()) if (!this.chunks.has(key) && !this.firstWanted.has(key)) this.firstWanted.set(key, t);
    for (const key of [...this.firstWanted.keys()]) if (!best.has(key)) this.firstWanted.delete(key);
    for (const req of this.active) {
      if (!req.rec.aborted && !req.keys.some((k) => best.has(k))) {
        req.rec.aborted = true;
        req.controller.abort();
        this.aborted++;
      }
    }
    this.lastBest = best;
    this.pump();
  }

  private pump() {
    const best = this.lastBest;
    const queue = [...best.values()].filter((w) => !this.chunks.has(w.key) && !this.flights.has(w.key)).sort(order);
    this.samples.push({ t: performance.now(), active: this.active.size, queued: queue.length });
    const covered = new Set<number>();
    const queued = new Map(queue.map((w) => [w.key, w]));
    for (const w of queue) {
      if (this.active.size >= this.cfg.maxInFlight) break;
      if (covered.has(w.key)) continue;
      if (this.cfg.batch === 'none') {
        this.start([w], null);
        covered.add(w.key);
      } else if (this.cfg.batch === 'tiles') {
        const take: Want[] = [];
        let sum = 0;
        for (const x of queue) {
          if (covered.has(x.key)) continue;
          const len = x.length ?? 0;
          if (take.length > 0 && (sum + len > this.cfg.tileBytes || take.length >= this.cfg.tileMax)) break;
          take.push(x);
          sum += len;
        }
        for (const x of take) covered.add(x.key);
        this.start(take, null);
      } else if (this.cfg.batch === 'bundle') {
        const take = queue.filter((x) => !covered.has(x.key)).slice(0, this.cfg.bundleN);
        for (const x of take) covered.add(x.key);
        this.start(take, null);
      } else {
        const range = this.cfg.batch === 'group' ? this.groupRange(w) : this.runRange(w, queued, covered);
        if (!range) continue;
        const keys: number[] = [];
        for (let c = range.lo; c <= range.hi; c++) {
          keys.push(w.copy * KEY + c);
          covered.add(w.copy * KEY + c);
        }
        this.start([w], range, keys);
      }
    }
  }

  private groupRange(w: Want) {
    const g = this.cfg.group;
    let lo = Math.floor(w.chunk / g) * g;
    let hi = Math.min(lo + g - 1, this.nChunks - 1);
    const busy = (c: number) => this.chunks.has(w.copy * KEY + c) || this.flights.has(w.copy * KEY + c);
    while (lo < w.chunk && busy(lo)) lo++;
    while (hi > w.chunk && busy(hi)) hi--;
    return { lo, hi };
  }

  private runRange(w: Want, queued: Map<number, Want>, covered: Set<number>) {
    let lo = w.chunk;
    let hi = w.chunk;
    const has = (c: number) => queued.has(w.copy * KEY + c) && !covered.has(w.copy * KEY + c);
    for (let grew = true; grew; ) {
      grew = false;
      for (let d = 1; d <= this.cfg.gap + 1 && hi - lo + 1 < this.cfg.maxRun; d++) {
        if (hi + d < this.nChunks && has(hi + d)) {
          hi += d;
          grew = true;
          break;
        }
        if (lo - d >= 0 && has(lo - d)) {
          lo -= d;
          grew = true;
          break;
        }
      }
    }
    return { lo, hi };
  }

  private async start(wants: Want[], range: { lo: number; hi: number } | null, keysIn?: number[]) {
    const controller = new AbortController();
    const keys = keysIn ?? wants.map((w) => w.key);
    const now = performance.now();
    const wantedTimes = wants.map((w) => this.firstWanted.get(w.key) ?? now);
    const rec: ReqRecord = { id: this.nextId++, batch: this.cfg.batch, keys, wanted: Math.min(...wantedTimes), dispatch: now, headers: 0, done: 0, bytes: 0, aborted: false, urlLen: 0, tiles: keys.length };
    const req: Req = { rec, controller, keys };
    this.reqs.push(rec);
    this.active.add(req);
    for (const k of keys) this.flights.set(k, req);
    this.requests++;
    const cb = this.chunkBytes;
    let url: string;
    let headers: Record<string, string> = {};
    if (this.cfg.batch === 'tiles') url = `/tiles?r=${rec.id}&l=${wants.map((w) => `${w.copy}:${w.offset}:${w.length}`).join(',')}`;
    else if (this.cfg.batch === 'bundle') url = `/bundle?r=${rec.id}&l=${wants.map((w) => `${w.copy}:${w.chunk}`).join(',')}`;
    else if (range) {
      url = `/lod/${wants[0].copy}/archive.bin?r=${rec.id}`;
      headers = { Range: `bytes=${range.lo * cb}-${(range.hi + 1) * cb - 1}` };
    } else url = `/lod/${wants[0].copy}/c${wants[0].chunk}.bin?r=${rec.id}`;
    rec.urlLen = url.length;
    const parts: Uint8Array[] = [];
    let received = 0;
    let emitted = 0;
    let ends: number[] = keys.map((_, j) => (j + 1) * cb);
    const take = (from: number, to: number) => {
      const out = new Uint8Array(to - from);
      let at = 0;
      let o = 0;
      for (const p of parts) {
        const s = Math.max(from, at);
        const e = Math.min(to, at + p.length);
        if (e > s) out.set(p.subarray(s - at, e - at), o), (o += e - s);
        at += p.length;
      }
      return out;
    };
    const emit = (final: boolean) => {
      while (emitted < keys.length) {
        const start = emitted === 0 ? 0 : ends[emitted - 1];
        const end = ends[emitted];
        if (received < end && !(final && received > start)) break;
        const data = take(start, Math.min(end, received));
        const key = keys[emitted];
        emitted++;
        if (!this.chunks.has(key)) this.chunks.set(key, data);
        this.chunkInfo.set(key, { req: rec.id, wantedAt: this.firstWanted.get(key) ?? rec.wanted, doneAt: performance.now() });
        this.firstWanted.delete(key);
        this.flights.delete(key);
        this.onChunk();
      }
    };
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal, headers });
      rec.headers = performance.now();
      const sizes = response.headers.get('x-chunk-sizes');
      if (sizes) {
        let acc = 0;
        ends = sizes.split(',').map((n) => (acc += Number(n)));
      }
      const reader = response.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        received += value.length;
        rec.bytes += value.length;
        this.bytesFetched += value.length;
        emit(false);
      }
      emit(true);
      rec.done = performance.now();
    } catch {
      rec.done = performance.now();
      rec.aborted = true;
    }
    for (const k of keys) if (this.flights.get(k) === req) this.flights.delete(k);
    this.active.delete(req);
    if (this.cfg.kick) this.pump();
  }
}
