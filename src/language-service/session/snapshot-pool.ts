import type { API } from 'typescript/sync';

export interface Pooled {
  dispose(): void;
  drop(): void;
}

export class SnapshotPool {
  private readonly live = new Set<Pooled>();
  private readonly pins = new Map<Pooled, number>();
  private readonly retiring = new Set<Pooled>();
  private api: API | undefined;

  constructor(private readonly limit: number) {}

  get size(): number {
    return this.live.size;
  }

  touch(api: API, item: Pooled): void {
    this.dropAllWhenApiChanged(api);
    this.retiring.delete(item);
    this.live.delete(item);
    this.live.add(item);
    for (const oldest of this.live) {
      if (this.live.size <= this.limit) return;
      if (oldest === item || this.pins.has(oldest)) continue;
      this.live.delete(oldest);
      oldest.dispose();
    }
  }

  holding<T>(item: Pooled, use: () => T): T {
    this.pins.set(item, (this.pins.get(item) ?? 0) + 1);
    try {
      return use();
    } finally {
      const left = (this.pins.get(item) ?? 1) - 1;
      if (left === 0) this.pins.delete(item);
      else this.pins.set(item, left);
      if (this.pins.size === 0) this.retireWaiting();
    }
  }

  forget(item: Pooled): void {
    this.live.delete(item);
    this.retiring.delete(item);
  }

  retire(item: Pooled): void {
    this.retiring.add(item);
    if (this.pins.size === 0) this.retireWaiting();
  }

  private retireWaiting(): void {
    for (const item of [...this.retiring]) {
      this.retiring.delete(item);
      this.live.delete(item);
      disposeAbandoned(item);
    }
  }

  private dropAllWhenApiChanged(api: API): void {
    if (this.api === api) return;
    this.api = api;
    for (const item of this.live) item.drop();
    this.live.clear();
  }
}

function disposeAbandoned(item: Pooled): void {
  try {
    item.dispose();
  } catch {
    item.drop();
  }
}
