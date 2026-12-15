// Implements: Rule 11.11

import type { ResidentArrayState } from '../../core/resident.js';
import type { RhiBuffer, RhiDevice, RhiTextureView } from '../../rhi/rhi.js';
import { whiteTexture } from '../../rhi/white-texture.js';

export class GlDrawing {
  #guard: RhiTextureView | undefined;
  readonly uploads = new WeakMap<
    ResidentArrayState,
    Map<string, { buffer: RhiBuffer; version: number }>
  >();

  readonly #records = new WeakMap<ResidentArrayState, { host: ArrayLike<number> }>();

  #collecting: Set<ResidentArrayState> | undefined;

  readonly #writing = new Map<ResidentArrayState, number>();

  constructor(readonly rhi: RhiDevice) {}

  settled(state: ResidentArrayState): boolean {
    return (
      state.host !== undefined &&
      state.fresh !== 'device' &&
      state.next === undefined &&
      !state.clearPending &&
      !state.ahead &&
      !this.#writing.has(state)
    );
  }

  mark(written: readonly ResidentArrayState[]): () => void {
    for (const s of written) this.#writing.set(s, (this.#writing.get(s) ?? 0) + 1);
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      for (const s of written) {
        const left = this.#writing.get(s)! - 1;
        if (left === 0) this.#writing.delete(s);
        else this.#writing.set(s, left);
      }
    };
  }

  uploadedNow(
    state: ResidentArrayState,
    as: string,
    pack: () => ArrayBufferView,
    make: (size: number) => RhiBuffer,
  ): () => RhiBuffer {
    this.uploaded(state, as, pack, make);
    return () => this.uploads.get(state)!.get(as)!.buffer;
  }

  recordedNow(state: ResidentArrayState): () => ArrayLike<number> {
    const host = Uint32Array.from(state.view() as ArrayLike<number>);
    let cell = this.#records.get(state);
    if (cell === undefined) this.#records.set(state, (cell = { host }));
    else cell.host = host;
    this.#collecting?.add(state);
    const shared = cell;
    return () => shared.host;
  }

  collectingRecords<T>(record: () => T): { value: T; states: ReadonlySet<ResidentArrayState> } {
    const outer = this.#collecting;
    const states = new Set<ResidentArrayState>();
    this.#collecting = states;
    try {
      return { value: record(), states };
    } finally {
      this.#collecting = outer;
    }
  }

  sealRecords(states: Iterable<ResidentArrayState>): void {
    for (const s of states) this.#records.delete(s);
  }

  guard(): RhiTextureView {
    if (this.#guard === undefined) {
      const t = whiteTexture(this.rhi);
      this.#guard = this.rhi.createView(t);
    }
    return this.#guard;
  }

  uploaded(
    state: ResidentArrayState,
    as: string,
    pack: () => ArrayBufferView,
    make: (size: number) => RhiBuffer,
  ): RhiBuffer {
    let byKind = this.uploads.get(state);
    if (byKind === undefined) this.uploads.set(state, (byKind = new Map()));
    const hit = byKind.get(as);
    if (hit !== undefined && hit.version === state.version) return hit.buffer;
    const bytes = pack();
    let buffer = hit?.buffer;
    if (buffer === undefined || buffer.size !== bytes.byteLength) {
      if (buffer !== undefined) this.rhi.destroyBuffer(buffer);
      buffer = make(bytes.byteLength);
    }
    this.rhi.writeBuffer(buffer, 0, bytes);
    byKind.set(as, { buffer, version: state.version });
    return buffer;
  }
}
