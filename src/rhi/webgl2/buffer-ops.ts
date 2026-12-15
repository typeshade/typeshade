import type { RhiBuffer } from '../rhi.js';
import { dropDataTextures } from './data-texture.js';
import type { GlBuffer } from './handles.js';
import type { GL } from './types.js';
import type { GlValidation } from './validation.js';

export function writeGlBuffer(
  gl: GL,
  validation: GlValidation,
  buffer: RhiBuffer,
  byteOffset: number,
  data: ArrayBuffer | ArrayBufferView,
): void {
  const b = buffer as GlBuffer;
  const bytes = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
  if (b.bytes === undefined) {
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, b.native!);
    gl.bufferSubData(gl.COPY_WRITE_BUFFER, byteOffset, bytes);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    return;
  }
  if (byteOffset + bytes.length > b.size)
    validation.fail(
      `writeBuffer: ${bytes.length} bytes at ${byteOffset} do not fit a buffer of ${b.size}.`,
    );
  b.bytes.set(bytes, byteOffset);
  b.markChanged();
}

export function readGlBuffer(buffer: RhiBuffer): Promise<ArrayBuffer> {
  const b = buffer as GlBuffer;
  if (b.destroyed) return Promise.reject(new TypeError('readBuffer: the buffer was destroyed.'));
  if (b.bytes === undefined)
    return Promise.reject(new TypeError('readBuffer on WebGL2 reads a buffer the device made.'));
  return Promise.resolve(b.bytes.slice().buffer);
}

export function destroyGlBuffer(gl: GL, buffer: RhiBuffer): void {
  const b = buffer as GlBuffer;
  b.destroyed = true;
  if (b.owned && b.native !== undefined) gl.deleteBuffer(b.native);
  dropDataTextures(gl, b);
  if (b.first !== undefined) gl.deleteBuffer(b.first.native);
  b.first = undefined;
  for (const entry of b.rebased.values()) gl.deleteBuffer(entry.native);
  b.rebased.clear();
}
