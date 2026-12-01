import type { RhiBuffer, RhiBufferUsage, RhiDevice } from '../../rhi/rhi.js';

export class BufferPool {
  readonly #free = new Map<string, RhiBuffer[]>();
  #taken: [string, RhiBuffer][] = [];
  constructor(private readonly device: RhiDevice) {}

  take(size: number, usage: readonly RhiBufferUsage[]): RhiBuffer {
    const rounded = Math.max(16, Math.ceil(size / 16) * 16);
    const key = `${[...usage].sort().join('|')}:${rounded}`;
    const b = this.#free.get(key)?.pop() ?? this.device.createBuffer({ size: rounded, usage });
    this.#taken.push([key, b]);
    return b;
  }

  release(done: Promise<unknown>): void {
    const taken = this.#taken;
    this.#taken = [];
    const back = (): void => {
      for (const [key, b] of taken.reverse()) {
        let list = this.#free.get(key);
        if (list === undefined) this.#free.set(key, (list = []));
        list.push(b);
      }
    };
    void done.then(back, back);
  }

  destroy(): void {
    for (const list of this.#free.values()) for (const b of list) this.device.destroyBuffer(b);
    for (const [, b] of this.#taken) this.device.destroyBuffer(b);
    this.#free.clear();
    this.#taken = [];
  }
}
