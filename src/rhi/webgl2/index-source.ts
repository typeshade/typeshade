import type { GL } from './types.js';
import type { GlBuffer } from './handles.js';

export interface IndexSource {
  readonly buffer: GlBuffer;
  readonly type: number;
}

export function readIndices(
  gl: GL,
  index: IndexSource,
  first: number,
  count: number,
): Uint16Array | Uint32Array {
  const b = index.buffer;
  const wide = index.type === gl.UNSIGNED_INT;
  const width = wide ? 4 : 2;
  if (b.bytes === undefined) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.native!);
    const size = gl.getBufferParameter(gl.ELEMENT_ARRAY_BUFFER, gl.BUFFER_SIZE) as number;
    const n = Math.max(0, Math.min(count, Math.floor(size / width) - first));
    const source = wide ? new Uint32Array(n) : new Uint16Array(n);
    if (n > 0) gl.getBufferSubData(gl.ELEMENT_ARRAY_BUFFER, first * width, source);
    return source;
  }
  const n = Math.max(0, Math.min(count, Math.floor(b.size / width) - first));
  const at = n > 0 ? first * width : 0;
  return wide ? new Uint32Array(b.bytes.buffer, at, n) : new Uint16Array(b.bytes.buffer, at, n);
}
