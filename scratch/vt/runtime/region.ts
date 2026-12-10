import type { Archive, TileRef } from './archive';
import { SlotClock } from './slots';

export interface RegionConfig {
  maxConcurrent: number;
  full: boolean;
}

interface Flight {
  controller: AbortController;
  refs: Map<number, TileRef>;
  start: number;
}

export class RegionScheduler {
  private wanted = new Map<number, TileRef>();
  private latest = new Set<number>();
  private loading = new Set<number>();
  private flights = new Map<string, Flight>();
  active = 0;
  wastedBytes = 0;
  tilesRequested = 0;
  aborted = 0;
  regionRequests = 0;
  readonly slots = new SlotClock();
  onIssue: (refs: Iterable<TileRef>) => void = () => {};

  constructor(
    private archive: Archive,
    private config: RegionConfig,
    private isResident: (key: number) => boolean,
    private onTile: (ref: TileRef, data: Uint8Array) => void,
  ) {}

  want(refs: TileRef[]) {
    this.wanted.clear();
    this.latest = new Set(refs.map((r) => r.key));
    for (const r of refs) if (!this.isResident(r.key) && !this.loading.has(r.key)) this.wanted.set(r.key, r);
    for (const flight of this.flights.values()) {
      let useful = false;
      for (const ref of flight.refs.values()) if (this.relevant(ref)) useful = true;
      if (!useful) {
        flight.controller.abort();
        this.aborted++;
      }
    }
    this.pump();
  }

  private relevant(ref: TileRef) {
    if (this.latest.has(ref.key)) return true;
    if (!this.config.full) return false;
    const parent = this.archive.parent(ref);
    return parent !== null && this.latest.has(parent.key);
  }

  done(key: number) {
    this.loading.delete(key);
    this.pump();
  }

  isLoading(key: number) {
    return this.loading.has(key);
  }

  pending() {
    return this.wanted.size + this.loading.size;
  }

  private pump() {
    if (this.active >= this.config.maxConcurrent || this.wanted.size === 0) return;
    const byRegion = new Map<string, { band: number; start: number; items: { ref: TileRef; inner: number }[] }>();
    for (const ref of this.wanted.values()) {
      const r = this.archive.regionOf(ref);
      if (this.flights.has(r.id)) continue;
      let g = byRegion.get(r.id);
      if (!g) byRegion.set(r.id, (g = { band: r.band, start: r.regionStart, items: [] }));
      g.items.push({ ref, inner: r.inner });
    }
    const order = [...byRegion.entries()].sort((a, b) => b[1].band - a[1].band || b[1].items.length - a[1].items.length);
    for (const [id, g] of order) {
      if (this.active >= this.config.maxConcurrent) return;
      g.items.sort((a, b) => a.inner - b.inner);
      const first = g.items[0].ref;
      const last = g.items[g.items.length - 1].ref;
      const start = first.offset;
      let length = last.offset + last.length - start;
      const refs = new Map<number, TileRef>();
      if (this.config.full) {
        const all = this.archive.regionTiles(first);
        const end = all[all.length - 1].offset + all[all.length - 1].length;
        length = end - start;
        for (const t of all) if (t.offset >= start && !this.isResident(t.key)) refs.set(t.key, t);
      }
      for (const it of g.items) {
        refs.set(it.ref.key, it.ref);
        this.wanted.delete(it.ref.key);
        this.loading.add(it.ref.key);
      }
      this.tilesRequested += refs.size;
      this.regionRequests++;
      this.run(id, { controller: new AbortController(), refs, start }, length);
    }
  }

  private run(id: string, flight: Flight, length: number) {
    this.flights.set(id, flight);
    this.active++;
    this.slots.update(this.active >= this.config.maxConcurrent);
    this.onIssue(flight.refs.values());
    const tileBytes = this.archive.tileBytes;
    const delivered = new Set<number>();
    const byIndex = new Map<number, TileRef>();
    const rangeTiles = Math.floor(length / tileBytes);
    for (let i = 0; i < rangeTiles; i++) {
      const offset = flight.start + i * tileBytes;
      for (const ref of flight.refs.values()) if (ref.offset === offset) byIndex.set(i, ref);
    }
    let nextTile = 0;
    this.archive
      .streamRange(flight.start, length, flight.controller.signal, (buffer, received) => {
        while ((nextTile + 1) * tileBytes <= received) {
          const ref = byIndex.get(nextTile);
          const slice = buffer.slice(nextTile * tileBytes, (nextTile + 1) * tileBytes);
          nextTile++;
          if (!ref) {
            this.wastedBytes += tileBytes;
            continue;
          }
          delivered.add(ref.key);
          flight.refs.delete(ref.key);
          if (this.relevant(ref) && !this.isResident(ref.key)) this.onTile(ref, slice);
          else {
            this.wastedBytes += tileBytes;
            this.loading.delete(ref.key);
          }
        }
      })
      .then(({ received }) => {
        this.wastedBytes += received - nextTile * tileBytes;
        for (const key of flight.refs.keys()) this.loading.delete(key);
      })
      .catch((e) => {
        console.error('region failed', e);
        for (const key of flight.refs.keys()) this.loading.delete(key);
      })
      .finally(() => {
        this.flights.delete(id);
        this.active--;
        this.slots.update(false);
        this.pump();
      });
  }
}
