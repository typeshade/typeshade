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

  readonly #writing = new Map<ResidentArrayState, number>();
  readonly #users = new Map<RhiBuffer, number>();
  readonly #retired = new Set<RhiBuffer>();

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

  taking(upload: () => RhiBuffer, held: RhiBuffer[]): () => RhiBuffer {
    const buffer = upload();
    this.#users.set(buffer, (this.#users.get(buffer) ?? 0) + 1);
    held.push(buffer);
    return () => buffer;
  }

  release(held: readonly RhiBuffer[]): void {
    for (const buffer of held) {
      const left = this.#users.get(buffer)! - 1;
      if (left > 0) {
        this.#users.set(buffer, left);
        continue;
      }
      this.#users.delete(buffer);
      if (this.#retired.delete(buffer)) this.rhi.destroyBuffer(buffer);
    }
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
    if (buffer !== undefined && this.#users.has(buffer)) {
      this.#retired.add(buffer);
      buffer = undefined;
    } else if (buffer !== undefined && buffer.size !== bytes.byteLength) {
      this.rhi.destroyBuffer(buffer);
      buffer = undefined;
    }
    buffer ??= make(bytes.byteLength);
    this.rhi.writeBuffer(buffer, 0, bytes);
    byKind.set(as, { buffer, version: state.version });
    return buffer;
  }
}
