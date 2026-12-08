import type { RhiBuffer, RhiBufferUsage, RhiDevice } from '../../rhi/rhi.js';
import { DEFAULT_POOL_BYTES, FreePool } from '../free-pool.js';

export type Taken = readonly [key: string, buffer: RhiBuffer, bytes: number];

export class BufferPool {
  readonly #free = new FreePool<RhiBuffer>(DEFAULT_POOL_BYTES, (b) => this.device.destroyBuffer(b));
  #taken: Taken[] = [];
  readonly #pending = new Set<Taken[]>();
  readonly #open = new Set<WeakRef<Taken[]>>();
  readonly #refs = new WeakMap<Taken[], WeakRef<Taken[]>>();
  #depth = 0;
  #destroyed = false;
  constructor(private readonly device: RhiDevice) {}

  take(size: number, usage: readonly RhiBufferUsage[]): RhiBuffer {
    const rounded = Math.max(16, Math.ceil(size / 16) * 16);
    const key = `${[...usage].sort().join('|')}:${rounded}`;
    const b = this.#free.takeNewest(key) ?? this.device.createBuffer({ size: rounded, usage });
    this.#taken.push([key, b, rounded]);
    if (!this.#refs.has(this.#taken)) {
      const ref = new WeakRef(this.#taken);
      this.#refs.set(this.#taken, ref);
      this.#open.add(ref);
    }
    return b;
  }

  get scoped(): boolean {
    return this.#depth > 0;
  }

  within<T>(taken: Taken[], record: () => T): T {
    const outer = this.#taken;
    this.#taken = taken;
    this.#depth++;
    try {
      return record();
    } finally {
      this.#taken = outer;
      this.#depth--;
    }
  }

  release(done: Promise<unknown>, taken: Taken[] = this.#taken): void {
    const ref = this.#refs.get(taken);
    if (ref !== undefined) this.#open.delete(ref);
    this.#refs.delete(taken);
    for (const r of this.#open) if (r.deref() === undefined) this.#open.delete(r);
    const back = taken.splice(0).reverse();
    this.#pending.add(back);
    const put = (): void => {
      if (this.#pending.delete(back))
        for (const [key, b, bytes] of back)
          if (this.#destroyed) this.device.destroyBuffer(b);
          else this.#free.put(key, b, bytes);
    };
    void done.then(put, put);
  }

  destroy(): void {
    for (const b of this.#free.drain()) this.device.destroyBuffer(b);
    const open = [...this.#open].map((r) => r.deref()).filter((g) => g !== undefined);
    for (const group of [...open, ...this.#pending])
      for (const [, b] of group) this.device.destroyBuffer(b);
    for (const group of open) {
      group.splice(0);
      this.#refs.delete(group);
    }
    this.#open.clear();
    this.#pending.clear();
    this.#destroyed = true;
  }
}
