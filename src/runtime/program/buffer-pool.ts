import type { ConsoleLog } from '../../core/console.js';
import type { RhiBuffer, RhiBufferUsage, RhiDevice } from '../../rhi/rhi.js';
import { DEFAULT_POOL_BYTES, FreePool } from '../free-pool.js';

export interface ConsoleRecord {
  readonly log: ConsoleLog;
  readonly entry: string;
  readonly size: number;
}

export interface Recording {
  readonly lease: BufferLease;
  readonly console?: RhiBuffer;
}

interface Taken {
  readonly key: string;
  readonly order: number;
  readonly bytes: number;
  console?: ConsoleRecord;
}

export class BufferLease {
  #taken = new Map<RhiBuffer, Taken>();
  constructor(private readonly pool: BufferPool) {}

  take(size: number, usage: readonly RhiBufferUsage[]): RhiBuffer {
    const { buffer, key, order, bytes } = this.pool.checkOut(size, usage);
    this.#taken.set(buffer, { key, order, bytes });
    return buffer;
  }

  recordConsole(buffer: RhiBuffer, record: ConsoleRecord): void {
    this.#taken.get(buffer)!.console = record;
  }

  drainConsole(): (ConsoleRecord & { readonly buffer: RhiBuffer })[] {
    return this.#inOrder().flatMap(([buffer, taken]) => {
      const record = taken.console;
      if (record === undefined) return [];
      delete taken.console;
      return [{ ...record, buffer }];
    });
  }

  adopt(from: BufferLease, since = 0): void {
    for (const [buffer, taken] of from.#taken)
      if (taken.order > since) {
        from.#taken.delete(buffer);
        this.#taken.set(buffer, taken);
      }
  }

  submitting<T>(submit: () => T): T {
    try {
      return submit();
    } catch (err) {
      this.release(Promise.resolve());
      throw err;
    }
  }

  release(done: Promise<unknown>): void {
    const taken = this.#inOrder().reverse();
    this.#taken = new Map();
    for (const [buffer] of taken) this.pool.leaving(buffer);
    const back = (): void => {
      for (const [buffer, { key, bytes }] of taken) this.pool.checkIn(key, buffer, bytes);
    };
    void done.then(back, back);
  }

  #inOrder(): [RhiBuffer, Taken][] {
    return [...this.#taken].sort(([, a], [, b]) => a.order - b.order);
  }
}

export class BufferPool {
  readonly #free = new FreePool<RhiBuffer>(DEFAULT_POOL_BYTES, (buffer) =>
    this.device.destroyBuffer(buffer),
  );
  readonly #held = new Set<RhiBuffer>();
  readonly #recorders = new WeakMap<object, BufferLease>();
  readonly unattributed = new BufferLease(this);
  #order = 0;
  constructor(private readonly device: RhiDevice) {}

  get mark(): number {
    return this.#order;
  }

  lease(): BufferLease {
    return new BufferLease(this);
  }

  bind(lease: BufferLease, ...recorders: readonly object[]): void {
    for (const recorder of recorders) this.#recorders.set(recorder, lease);
  }

  leaseFor(target: unknown): BufferLease {
    if (typeof target !== 'object' || target === null) return this.unattributed;
    const bound = this.#recorders.get(target);
    if (bound !== undefined) return bound;
    if ('encoder' in target && 'pass' in target) return this.leaseFor(target.encoder);
    if ('raw' in target) return this.leaseFor(target.raw);
    const isEncoder =
      this.device.fromNative('compute-pass', target) === undefined && 'beginComputePass' in target;
    if (!isEncoder) return this.unattributed;
    const lease = this.lease();
    this.bind(lease, target);
    return lease;
  }

  submissionOf(encoders: readonly object[]): BufferLease {
    const submission = this.lease();
    for (const encoder of encoders) {
      const recorded = this.#recorders.get(encoder);
      if (recorded !== undefined) submission.adopt(recorded);
    }
    submission.adopt(this.unattributed);
    return submission;
  }

  checkOut(
    size: number,
    usage: readonly RhiBufferUsage[],
  ): {
    readonly buffer: RhiBuffer;
    readonly key: string;
    readonly order: number;
    readonly bytes: number;
  } {
    const rounded = Math.max(16, Math.ceil(size / 16) * 16);
    const key = `${[...usage].sort().join('|')}:${rounded}`;
    const buffer = this.#free.takeNewest(key) ?? this.device.createBuffer({ size: rounded, usage });
    this.#held.add(buffer);
    return { buffer, key, order: ++this.#order, bytes: rounded };
  }

  leaving(buffer: RhiBuffer): void {
    this.#held.delete(buffer);
  }

  checkIn(key: string, buffer: RhiBuffer, bytes: number): void {
    this.#free.put(key, buffer, bytes);
  }

  destroy(): void {
    for (const b of this.#free.drain()) this.device.destroyBuffer(b);
    for (const b of this.#held) this.device.destroyBuffer(b);
    this.#held.clear();
  }
}
