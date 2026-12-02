import type { RhiBuffer, RhiBufferUsage, RhiDevice } from '../../rhi/rhi.js';
import { DEFAULT_POOL_BYTES, FreePool } from '../free-pool.js';

type Taken = readonly [key: string, buffer: RhiBuffer, bytes: number];

export class BufferPool {
  readonly #free = new FreePool<RhiBuffer>(DEFAULT_POOL_BYTES, (b) => this.device.destroyBuffer(b));
  #taken: Taken[] = [];
  readonly #pending = new Set<Taken[]>();
  constructor(private readonly device: RhiDevice) {}

  take(size: number, usage: readonly RhiBufferUsage[]): RhiBuffer {
    const rounded = Math.max(16, Math.ceil(size / 16) * 16);
    const key = `${[...usage].sort().join('|')}:${rounded}`;
    const b = this.#free.takeNewest(key) ?? this.device.createBuffer({ size: rounded, usage });
    this.#taken.push([key, b, rounded]);
    return b;
  }

  release(done: Promise<unknown>): void {
    const taken = this.#taken;
    this.#taken = [];
    this.#pending.add(taken);
    const back = (): void => {
      if (this.#pending.delete(taken))
        for (const [key, b, bytes] of taken.reverse()) this.#free.put(key, b, bytes);
    };
    void done.then(back, back);
  }

  destroy(): void {
    for (const b of this.#free.drain()) this.device.destroyBuffer(b);
    for (const group of [this.#taken, ...this.#pending])
      for (const [, b] of group) this.device.destroyBuffer(b);
    this.#taken = [];
    this.#pending.clear();
  }
}
