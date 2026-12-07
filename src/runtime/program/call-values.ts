import type { RhiBuffer } from '../../rhi/rhi.js';

export class CallWords {
  constructor(readonly words: Uint32Array) {}
}

export class CallBuffer {
  constructor(
    readonly buffer: RhiBuffer,
    readonly size?: number,
  ) {}
}
