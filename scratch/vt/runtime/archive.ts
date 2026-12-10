export interface LevelInfo {
  width: number;
  height: number;
  tilesX: number;
  tilesY: number;
  firstIndex: number;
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

export class Archive {
  levels: LevelInfo[] = [];
  index!: Uint32Array;
  payload = 128;
  border = 4;
  tileCount = 0;
  codec = 1;
  counters: Counters = { requests: 0, bytes: 0, inFlight: 0, maxInFlight: 0, fetchMs: 0 };
  requestLog: { range: string; start: number; headMs: number; endMs: number; bytes: number }[] = [];

  cacheMode: RequestCache = (new URLSearchParams(location.search).get('cache') ?? 'no-store') as RequestCache;

  constructor(readonly url: string) {}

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

  async open(): Promise<void> {
    const head = await this.fetchRange(0, 65536);
    const view = new DataView(head);
    const magic = new TextDecoder().decode(new Uint8Array(head, 0, 8));
    if (magic !== 'TSVTILE1') throw new Error(`bad magic ${magic}`);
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
      });
    }
    this.index = new Uint32Array(this.tileCount * 2);
    for (let i = 0; i < this.index.length; i++) this.index[i] = mv.getUint32(indexOffset + i * 4, true);
  }

  tile(key: number): TileRef {
    let level = this.levels.length - 1;
    while (level > 0 && this.levels[level].firstIndex > key) level--;
    const l = this.levels[level];
    const local = key - l.firstIndex;
    return { key, level, tx: local % l.tilesX, ty: Math.floor(local / l.tilesX), offset: this.index[key * 2], length: this.index[key * 2 + 1] };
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
