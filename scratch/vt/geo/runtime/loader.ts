export interface ChunkWant {
  chunk: number;
  cls: number;
  level: number;
  distance: number;
}

interface Flight {
  chunk: number;
  controller: AbortController;
  start: number;
  received: number;
  cls: number;
}

export interface RequestRecord {
  chunk: number;
  start: number;
  end: number;
  bytes: number;
  aborted: boolean;
  cls: number;
}

const order = (a: ChunkWant, b: ChunkWant) => a.cls - b.cls || a.level - b.level || a.distance - b.distance;

export class ChunkLoader {
  readonly chunks = new Map<number, Uint8Array>();
  readonly flights = new Map<number, Flight>();
  readonly records: RequestRecord[] = [];
  bytesFetched = 0;
  requests = 0;
  aborted = 0;
  onChunk: (chunk: number) => void = () => {};

  constructor(
    private base: string,
    private maxInFlight: number,
    private now: () => number,
  ) {}

  private partial = new Map<number, Uint8Array>();

  slice(chunk: number, local: number, length: number): Uint8Array | null {
    const whole = this.chunks.get(chunk);
    if (whole) return whole.subarray(local, local + length);
    const prefix = this.partial.get(chunk);
    return prefix && local + length <= prefix.length ? prefix.subarray(local, local + length) : null;
  }

  has(chunk: number, local: number, length: number) {
    return this.slice(chunk, local, length) !== null;
  }

  seed(chunk: number, data: Uint8Array, partial = false) {
    if (partial) this.partial.set(chunk, data);
    else this.chunks.set(chunk, data);
  }


  want(list: ChunkWant[]) {
    const best = new Map<number, ChunkWant>();
    for (const w of list) {
      const prev = best.get(w.chunk);
      if (!prev || order(w, prev) < 0) best.set(w.chunk, w);
    }
    for (const flight of [...this.flights.values()]) {
      if (!best.has(flight.chunk)) {
        flight.controller.abort();
        this.aborted++;
      }
    }
    const queue = [...best.values()].filter((w) => !this.chunks.has(w.chunk) && !this.flights.has(w.chunk)).sort(order);
    for (const w of queue) {
      if (this.flights.size >= this.maxInFlight) break;
      this.start(w);
    }
  }

  private async start(w: ChunkWant) {
    const flight: Flight = { chunk: w.chunk, controller: new AbortController(), start: this.now(), received: 0, cls: w.cls };
    this.flights.set(w.chunk, flight);
    this.requests++;
    let aborted = false;
    try {
      const prefix = this.partial.get(w.chunk);
      const headers: Record<string, string> = prefix ? { Range: `bytes=${prefix.length}-` } : {};
      const response = await fetch(`${this.base}/c${w.chunk}.bin`, { cache: 'no-store', signal: flight.controller.signal, headers });
      const reader = response.body!.getReader();
      const parts: Uint8Array[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        flight.received += value.length;
        this.bytesFetched += value.length;
      }
      const data = new Uint8Array((prefix?.length ?? 0) + flight.received);
      if (prefix) data.set(prefix, 0);
      let o = prefix?.length ?? 0;
      for (const p of parts) {
        data.set(p, o);
        o += p.length;
      }
      this.chunks.set(w.chunk, data);
      this.partial.delete(w.chunk);
    } catch {
      aborted = true;
    }
    this.flights.delete(w.chunk);
    this.records.push({ chunk: w.chunk, start: flight.start, end: this.now(), bytes: flight.received, aborted, cls: flight.cls });
    if (!aborted) this.onChunk(w.chunk);
  }
}
