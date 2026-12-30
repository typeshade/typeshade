export interface LevelInfo {
  width: number;
  height: number;
  tilesX: number;
  tilesY: number;
  firstIndex: number;
  base: number;
  side: number;
}

export interface Band {
  base: number;
  regionBytes: number;
  depth: number;
  rootLevel: number;
}

export interface TileRef {
  key: number;
  level: number;
  tx: number;
  ty: number;
  offset: number;
  length: number;
}

export interface Counters {
  requests: number;
  bytes: number;
  inFlight: number;
  maxInFlight: number;
  fetchMs: number;
}

export function morton(x: number, y: number): number {
  let d = 0;
  for (let i = 0; i < 16; i++) d += (((x >> i) & 1) << (2 * i)) + (((y >> i) & 1) << (2 * i + 1));
  return d;
}

export class Archive {
  levels: LevelInfo[] = [];
  index!: Uint32Array;
  payload = 128;
  border = 4;
  tileCount = 0;
  codec = 1;
  version = 1;
  tileBytes = 0;
  firstBlock: ArrayBuffer | null = null;
  bands: Band[] = [];
  bandDepth = 3;
  firstBlockBytes = 262144;
  counters: Counters = { requests: 0, bytes: 0, inFlight: 0, maxInFlight: 0, fetchMs: 0 };
  requestLog: { range: string; start: number; headMs: number; endMs: number; bytes: number }[] = [];

  blockBytes = Number(new URLSearchParams(location.search).get('chunks') ?? '0') * 1024;

  cacheMode: RequestCache = (new URLSearchParams(location.search).get('cache') ?? 'no-store') as RequestCache;

  constructor(readonly url: string) {
    this.firstBlockBytes = Number(new URLSearchParams(location.search).get('first') ?? (/\.tsvt[23]$/.test(url) ? '262144' : '65536'));
  }

  async fetchRange(start: number, length: number): Promise<ArrayBuffer> {
    const c = this.counters;
    c.requests++;
    c.inFlight++;
    const started = performance.now();
    c.maxInFlight = Math.max(c.maxInFlight, c.inFlight);
    try {
      const range = `bytes=${start}-${start + length - 1}`;
      const response = await fetch(this.url, { headers: { Range: range }, cache: this.cacheMode });
      const headMs = performance.now() - started;
      if (response.status !== 206) throw new Error(`range request returned ${response.status}`);
      const body = await response.arrayBuffer();
      c.bytes += body.byteLength;
      this.requestLog.push({ range, start: started, headMs, endMs: performance.now() - started, bytes: body.byteLength });
      return body;
    } finally {
      c.inFlight--;
      c.fetchMs += performance.now() - started;
    }
  }

  blockUrl(block: number | 'first'): string {
    const dir = this.url.slice(0, this.url.lastIndexOf('/'));
    return `${dir}/chunks-${this.blockBytes / 1024}/${block === 'first' ? 'first' : `b${block}`}.bin`;
  }

  async open(): Promise<void> {
    let head: ArrayBuffer;
    if (this.blockBytes) {
      const parts: Uint8Array[] = [];
      const { received } = await this.stream(this.blockUrl('first'), null, new AbortController().signal, (buffer) => (parts[0] = buffer));
      head = parts[0].slice(0, received).buffer;
    } else {
      head = await this.fetchRange(0, this.firstBlockBytes);
    }
    const magic = new TextDecoder().decode(new Uint8Array(head, 0, 8));
    if (magic === 'TSVTILE2' || magic === 'TSVTILE3') return this.openV2(head, magic === 'TSVTILE3' ? 3 : 2);
    if (magic !== 'TSVTILE1') throw new Error(`bad magic ${magic}`);
    const view = new DataView(head);
    const u = (i: number) => view.getUint32(8 + i * 4, true);
    this.payload = u(1);
    this.border = u(2);
    const levelCount = u(5);
    this.tileCount = u(6);
    this.codec = u(7);
    const levelTableOffset = u(8);
    const indexOffset = u(9);
    const metaEnd = u(10);
    let meta = head;
    if (metaEnd > head.byteLength) meta = await this.fetchRange(0, metaEnd);
    const mv = new DataView(meta);
    for (let i = 0; i < levelCount; i++) {
      const o = levelTableOffset + i * 20;
      this.levels.push({
        width: mv.getUint32(o, true),
        height: mv.getUint32(o + 4, true),
        tilesX: mv.getUint32(o + 8, true),
        tilesY: mv.getUint32(o + 12, true),
        firstIndex: mv.getUint32(o + 16, true),
        base: 0,
        side: 0,
      });
    }
    this.index = new Uint32Array(this.tileCount * 2);
    for (let i = 0; i < this.index.length; i++) this.index[i] = mv.getUint32(indexOffset + i * 4, true);
  }

  private openV2(head: ArrayBuffer, version: number) {
    const view = new DataView(head);
    const u = (i: number) => view.getUint32(8 + i * 4, true);
    this.version = version;
    this.firstBlock = head;
    this.payload = u(1);
    this.border = u(2);
    const levelCount = u(5);
    this.tileBytes = u(6);
    this.codec = u(7);
    this.tileCount = u(10);
    for (let i = 0; i < levelCount; i++) {
      const o = 64 + i * 32;
      const v = (k: number) => view.getUint32(o + k * 4, true);
      this.levels.push({ width: v(0), height: v(1), tilesX: v(2), tilesY: v(3), firstIndex: v(4), base: v(5), side: v(6) });
    }
    if (version === 3) {
      this.bandDepth = u(11);
      for (let i = 0; i * this.bandDepth < levelCount; i++) {
        const o = 64 + levelCount * 32 + i * 16;
        this.bands.push({ base: view.getUint32(o, true), regionBytes: view.getUint32(o + 4, true), depth: view.getUint32(o + 8, true), rootLevel: view.getUint32(o + 12, true) });
      }
    }
  }

  regionOf(ref: TileRef): { id: string; band: number; inner: number; regionStart: number; regionBytes: number } {
    const band = Math.floor(ref.level / this.bandDepth);
    const b = this.bands[band];
    const k = b.rootLevel - ref.level;
    const mask = (1 << k) - 1;
    const inner = ((4 ** k - 1) / 3) + morton(ref.tx & mask, ref.ty & mask);
    const regionStart = b.base + morton(ref.tx >> k, ref.ty >> k) * b.regionBytes;
    return { id: `${band}:${regionStart}`, band, inner, regionStart, regionBytes: b.regionBytes };
  }

  regionTiles(ref: TileRef): TileRef[] {
    const band = Math.floor(ref.level / this.bandDepth);
    const b = this.bands[band];
    const k0 = b.rootLevel - ref.level;
    const rx = ref.tx >> k0;
    const ry = ref.ty >> k0;
    const out: TileRef[] = [];
    for (let k = 0; k < b.depth; k++) {
      const level = b.rootLevel - k;
      const l = this.levels[level];
      const cells: { m: number; tx: number; ty: number }[] = [];
      for (let ly = 0; ly < 1 << k; ly++) for (let lx = 0; lx < 1 << k; lx++) cells.push({ m: morton(lx, ly), tx: (rx << k) + lx, ty: (ry << k) + ly });
      cells.sort((a, c) => a.m - c.m);
      for (const c of cells) if (c.tx < l.tilesX && c.ty < l.tilesY) out.push(this.tile(this.keyOf(level, c.tx, c.ty)));
    }
    return out;
  }

  async streamRange(start: number, length: number, signal: AbortSignal, onChunk: (buffer: Uint8Array, received: number) => void): Promise<{ received: number; aborted: boolean }> {
    const c = this.counters;
    c.requests++;
    c.inFlight++;
    const started = performance.now();
    c.maxInFlight = Math.max(c.maxInFlight, c.inFlight);
    const buffer = new Uint8Array(length);
    let received = 0;
    let aborted = false;
    let headMs = 0;
    try {
      const range = `bytes=${start}-${start + length - 1}`;
      const response = await fetch(this.url, { headers: { Range: range }, cache: this.cacheMode, signal });
      headMs = performance.now() - started;
      if (response.status !== 206) throw new Error(`range request returned ${response.status}`);
      const reader = response.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer.set(value, received);
        received += value.length;
        onChunk(buffer, received);
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') throw e;
      aborted = true;
    } finally {
      c.inFlight--;
      c.bytes += received;
      c.fetchMs += performance.now() - started;
      this.requestLog.push({ range: `bytes=${start}-${start + length - 1}${aborted ? ' aborted' : ''}`, start: started, headMs, endMs: performance.now() - started, bytes: received });
    }
    return { received, aborted };
  }

  async stream(url: string, range: { start: number; length: number } | null, signal: AbortSignal, onChunk: (buffer: Uint8Array, received: number) => void): Promise<{ received: number; aborted: boolean }> {
    const c = this.counters;
    c.requests++;
    c.inFlight++;
    const started = performance.now();
    c.maxInFlight = Math.max(c.maxInFlight, c.inFlight);
    const header = range ? `bytes=${range.start}-${range.start + range.length - 1}` : '';
    let buffer = new Uint8Array(range?.length ?? 0);
    let received = 0;
    let aborted = false;
    let headMs = 0;
    try {
      const response = await fetch(url, { headers: range ? { Range: header } : {}, cache: this.cacheMode, signal });
      headMs = performance.now() - started;
      if (response.status !== (range ? 206 : 200)) throw new Error(`request returned ${response.status}`);
      if (!range) buffer = new Uint8Array(Number(response.headers.get('content-length')));
      const reader = response.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer.set(value, received);
        received += value.length;
        c.bytes += value.length;
        onChunk(buffer, received);
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') throw e;
      aborted = true;
    } finally {
      c.inFlight--;
      c.fetchMs += performance.now() - started;
      this.requestLog.push({ range: `${range ? header : url}${aborted ? ' aborted' : ''}`, start: started, headMs, endMs: performance.now() - started, bytes: received });
    }
    return { received, aborted };
  }

  tile(key: number): TileRef {
    let level = this.levels.length - 1;
    while (level > 0 && this.levels[level].firstIndex > key) level--;
    const l = this.levels[level];
    const local = key - l.firstIndex;
    const tx = local % l.tilesX;
    const ty = Math.floor(local / l.tilesX);
    if (this.version === 3) {
      const r = this.regionOf({ key, level, tx, ty, offset: 0, length: 0 });
      return { key, level, tx, ty, offset: r.regionStart + r.inner * this.tileBytes, length: this.tileBytes };
    }
    if (this.version === 2) return { key, level, tx, ty, offset: l.base + morton(tx, ty) * this.tileBytes, length: this.tileBytes };
    return { key, level, tx, ty, offset: this.index[key * 2], length: this.index[key * 2 + 1] };
  }

  keyOf(level: number, tx: number, ty: number): number {
    const l = this.levels[level];
    return l.firstIndex + ty * l.tilesX + tx;
  }

  parent(ref: TileRef): TileRef | null {
    if (ref.level + 1 >= this.levels.length) return null;
    return this.tile(this.keyOf(ref.level + 1, ref.tx >> 1, ref.ty >> 1));
  }
}
