import type { Archive, TileRef } from './archive';
import { SlotClock } from './slots';

export const URGENT = 0;
export const VISIBLE = 1;
export const PREFETCH = 2;

export interface Want {
  ref: TileRef;
  cls: number;
  excess: number;
  coverage: number;
}

export interface V2Config {
  maxConcurrent: number;
  reserve: number;
  capBytes: number;
  layout: 'range' | 'region' | 'chunk';
}

interface Flight {
  controller: AbortController;
  url: string;
  start: number;
  length: number | null;
  refs: Map<number, TileRef>;
  block: number;
  received: number;
  delivered: number;
  issued: number;
}

interface Block {
  data: Uint8Array;
  received: number;
}

const order = (a: Want, b: Want) => a.cls - b.cls || b.excess - a.excess || b.coverage - a.coverage || b.ref.level - a.ref.level || a.ref.offset - b.ref.offset;

export class SchedulerV2 {
  private wanted = new Map<number, Want>();
  private needed = new Set<number>();
  private loading = new Set<number>();
  private flights = new Set<Flight>();
  private blocks = new Map<number, Block>();
  private durations: number[] = [];
  readonly slots = new SlotClock();
  wastedBytes = 0;
  tilesRequested = 0;
  aborted = 0;
  preempted = 0;
  memoryHits = 0;
  readonly regionRequests = 0;
  onIssue: (refs: Iterable<TileRef>) => void = () => {};

  constructor(
    private archive: Archive,
    private config: V2Config,
    private isResident: (key: number) => boolean,
    private onTile: (ref: TileRef, data: Uint8Array) => void,
  ) {
    if (config.layout === 'chunk') {
      const first = new Uint8Array(archive.firstBlock!);
      for (let b = 0; b * archive.blockBytes < first.length; b++) {
        const data = first.subarray(b * archive.blockBytes, (b + 1) * archive.blockBytes);
        this.blocks.set(b, { data, received: data.length });
      }
    }
  }

  p99() {
    if (this.durations.length < 8) return 300;
    const s = [...this.durations].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(s.length * 0.99))];
  }

  want(list: Want[], needed: Set<number>) {
    this.needed = needed;
    this.wanted.clear();
    for (const w of list) if (!this.isResident(w.ref.key)) this.wanted.set(w.ref.key, w);
    for (const flight of [...this.flights]) {
      if (!this.useful(flight)) {
        this.cancel(flight);
        this.aborted++;
      }
    }
    if (this.config.layout === 'chunk') this.harvest(true);
    this.pump();
  }

  done(key: number) {
    this.loading.delete(key);
    this.wanted.delete(key);
    this.pump();
  }

  isLoading(key: number) {
    return this.loading.has(key);
  }

  pending() {
    let waiting = 0;
    for (const key of this.wanted.keys()) if (!this.loading.has(key)) waiting++;
    return waiting + this.loading.size;
  }

  private blocksOf(ref: TileRef): number[] {
    const first = Math.floor(ref.offset / this.archive.blockBytes);
    const last = Math.floor((ref.offset + ref.length - 1) / this.archive.blockBytes);
    return first === last ? [first] : [first, last];
  }

  private serves(ref: TileRef) {
    if (this.wanted.has(ref.key)) return true;
    if (this.config.layout !== 'region') return false;
    const parent = this.archive.parent(ref);
    return this.needed.has(ref.key) || (parent !== null && this.needed.has(parent.key));
  }

  private useful(flight: Flight) {
    if (this.config.layout === 'chunk') {
      if (flight.received > 0) return true;
      for (const w of this.wanted.values()) if (this.blocksOf(w.ref).includes(flight.block)) return true;
      return false;
    }
    if (flight.refs.size === 0) return true;
    for (const ref of flight.refs.values()) if (this.serves(ref)) return true;
    return false;
  }

  private urgency(flight: Flight) {
    let cls = PREFETCH + 1;
    if (this.config.layout === 'chunk') {
      for (const w of this.wanted.values()) if (w.cls < cls && this.blocksOf(w.ref).includes(flight.block)) cls = w.cls;
    } else {
      for (const key of flight.refs.keys()) cls = Math.min(cls, this.wanted.get(key)?.cls ?? PREFETCH);
    }
    return cls;
  }

  private cancel(flight: Flight) {
    flight.controller.abort();
    this.release(flight);
    this.wastedBytes += flight.received - flight.delivered;
  }

  private release(flight: Flight) {
    if (!this.flights.delete(flight)) return;
    if (flight.block >= 0) {
      const block = this.blocks.get(flight.block);
      if (block && (flight.length === null || block.received < flight.length)) this.blocks.delete(flight.block);
      for (const w of this.wanted.values()) if (this.loading.has(w.ref.key) && !this.covered(w.ref)) this.loading.delete(w.ref.key);
    }
    for (const key of flight.refs.keys()) this.loading.delete(key);
    this.slots.update(this.flights.size >= this.config.maxConcurrent - this.config.reserve);
  }

  private inFlight(block: number) {
    for (const f of this.flights) if (f.block === block) return true;
    return false;
  }

  private covered(ref: TileRef) {
    return this.blocksOf(ref).every((b) => this.inFlight(b) || this.available(b, ref));
  }

  private available(b: number, ref: TileRef) {
    const block = this.blocks.get(b);
    if (!block) return false;
    const start = b * this.archive.blockBytes;
    return block.received >= Math.min(ref.offset + ref.length - start, this.archive.blockBytes);
  }

  private harvest(fromMemory: boolean) {
    const size = this.archive.blockBytes;
    for (const w of [...this.wanted.values()]) {
      const ref = w.ref;
      const parts = this.blocksOf(ref);
      if (this.isResident(ref.key) || !parts.every((b) => this.available(b, ref))) continue;
      const out = new Uint8Array(ref.length);
      for (const b of parts) {
        const from = Math.max(ref.offset, b * size);
        const to = Math.min(ref.offset + ref.length, (b + 1) * size);
        out.set(this.blocks.get(b)!.data.subarray(from - b * size, to - b * size), from - ref.offset);
      }
      if (fromMemory && !this.loading.has(ref.key)) this.memoryHits++;
      this.wanted.delete(ref.key);
      this.loading.add(ref.key);
      this.onTile(ref, out);
    }
  }

  private pump() {
    const queue = [...this.wanted.values()].filter((w) => !this.loading.has(w.ref.key) && !this.isResident(w.ref.key)).sort(order);
    const max = this.config.maxConcurrent;
    for (const top of queue) {
      if (this.loading.has(top.ref.key)) continue;
      if (top.cls === URGENT) {
        if (this.flights.size >= max && !this.preempt()) return;
      } else if (this.flights.size >= max - this.config.reserve) {
        return;
      }
      this.issue(top);
    }
  }

  private preempt() {
    let victim: Flight | null = null;
    let worst = URGENT;
    for (const f of this.flights) {
      const cls = this.urgency(f);
      const finished = f.block < 0 && f.refs.size === 0;
      if (!finished && (cls > worst || (cls === worst && victim && f.issued > victim.issued))) {
        victim = f;
        worst = cls;
      }
    }
    if (!victim) return false;
    this.cancel(victim);
    this.preempted++;
    return true;
  }

  private free(ref: TileRef) {
    return !this.isResident(ref.key) && !this.loading.has(ref.key);
  }

  private issue(top: Want) {
    const flight: Flight = { controller: new AbortController(), url: this.archive.url, start: top.ref.offset, length: top.ref.length, refs: new Map(), block: -1, received: 0, delivered: 0, issued: performance.now() };
    const size = this.archive.tileBytes;
    if (this.config.layout === 'chunk') {
      const block = this.blocksOf(top.ref).find((b) => !this.inFlight(b) && !this.available(b, top.ref));
      if (block === undefined) {
        this.loading.add(top.ref.key);
        return;
      }
      flight.block = block;
      flight.url = this.archive.blockUrl(block);
      flight.start = block * this.archive.blockBytes;
      flight.length = null;
    } else if (this.config.layout === 'region') {
      const tiles = this.archive.regionTiles(top.ref);
      let length = 0;
      for (let i = tiles.findIndex((t) => t.key === top.ref.key); i < tiles.length; i++) {
        const t = tiles[i];
        if (!this.free(t) || t.offset !== top.ref.offset + length || length + size > this.config.capBytes) break;
        flight.refs.set(t.key, t);
        length += size;
      }
      flight.length = length;
    } else {
      const at = new Map<number, TileRef>();
      for (const w of this.wanted.values()) if (w.cls <= Math.max(top.cls, VISIBLE) && this.free(w.ref)) at.set(w.ref.offset, w.ref);
      let start = top.ref.offset;
      let end = start + size;
      flight.refs.set(top.ref.key, top.ref);
      for (let t = at.get(end); t && end - start + size <= this.config.capBytes; t = at.get(end)) {
        flight.refs.set(t.key, t);
        end += size;
      }
      for (let t = at.get(start - size); t && end - start + size <= this.config.capBytes; t = at.get(start - size)) {
        flight.refs.set(t.key, t);
        start -= size;
      }
      flight.start = start;
      flight.length = end - start;
    }
    this.flights.add(flight);
    this.slots.update(this.flights.size >= this.config.maxConcurrent - this.config.reserve);
    if (flight.block >= 0) {
      const covered = [...this.wanted.values()].filter((w) => this.blocksOf(w.ref).includes(flight.block) && this.covered(w.ref)).map((w) => w.ref);
      for (const ref of covered) this.loading.add(ref.key);
      this.tilesRequested += covered.length;
      this.onIssue(covered);
    } else {
      for (const key of flight.refs.keys()) this.loading.add(key);
      this.tilesRequested += flight.refs.size;
      this.onIssue(flight.refs.values());
    }
    this.run(flight);
  }

  private run(flight: Flight) {
    const size = this.archive.tileBytes;
    let next = 0;
    this.archive
      .stream(flight.url, flight.block >= 0 ? null : { start: flight.start, length: flight.length! }, flight.controller.signal, (buffer, received) => {
        if (!this.flights.has(flight)) return;
        flight.received = received;
        if (flight.block >= 0) {
          this.blocks.set(flight.block, { data: buffer, received });
          this.harvest(false);
          return;
        }
        while ((next + 1) * size <= received) {
          const offset = flight.start + next * size;
          const slice = buffer.slice(next * size, (next + 1) * size);
          next++;
          let ref: TileRef | undefined;
          for (const r of flight.refs.values()) if (r.offset === offset) ref = r;
          if (!ref) continue;
          flight.refs.delete(ref.key);
          if ((this.config.layout !== 'region' || this.serves(ref)) && !this.isResident(ref.key)) {
            flight.delivered += size;
            this.wanted.delete(ref.key);
            this.onTile(ref, slice);
          } else {
            this.wastedBytes += size;
            this.loading.delete(ref.key);
          }
        }
      })
      .then(({ received, aborted }) => {
        if (aborted || !this.flights.has(flight)) return;
        this.durations.push(performance.now() - flight.issued);
        if (this.durations.length > 100) this.durations.shift();
        if (flight.block >= 0) flight.length = received;
      })
      .catch((e) => console.error('flight failed', e))
      .finally(() => {
        this.release(flight);
        this.pump();
      });
  }
}
