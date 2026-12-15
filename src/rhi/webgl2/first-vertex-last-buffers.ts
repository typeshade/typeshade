import type { FlatDraw, GL } from './types.js';
import { firstVertexLast } from './first-vertex-last.js';
import { readIndices } from './index-source.js';

export class FirstVertexLastBuffers {
  readonly #plain: ({ native: WebGLBuffer; count: number; first: number } | undefined)[] = [];
  #hosts: WebGLBuffer | undefined;

  of(
    gl: GL,
    { strip, count, first, baseVertex, index }: FlatDraw,
  ): {
    native: WebGLBuffer;
    count: number;
  } {
    const fill = (native: WebGLBuffer, indices: Uint32Array): void => {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, native);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    };
    if (index === undefined) {
      const plain = (this.#plain[strip ? 1 : 0] ??= {
        native: gl.createBuffer()!,
        count: 0,
        first: 0,
      });
      if (plain.count < count || plain.first !== first) {
        fill(plain.native, firstVertexLast(count, strip, undefined, -1, first));
        plain.count = count;
        plain.first = first;
      }
      return {
        native: plain.native,
        count: strip ? Math.max(0, count - 2) * 3 : count - (count % 3),
      };
    }
    const b = index.buffer;
    const wide = index.type === gl.UNSIGNED_INT;
    const restart = wide ? 0xffffffff : 0xffff;
    if (b.bytes === undefined) {
      const source = readIndices(gl, index, first, count);
      const indices = firstVertexLast(source.length, strip, source, restart, baseVertex);
      fill((this.#hosts ??= gl.createBuffer()!), indices);
      return { native: this.#hosts, count: indices.length };
    }
    const key = `${String(strip)} ${String(wide)} ${String(count)} ${String(first)} ${String(baseVertex)}`;
    if (b.first?.key === key) return b.first;
    const source = readIndices(gl, index, first, count);
    const indices = firstVertexLast(source.length, strip, source, restart, baseVertex);
    const built = (b.first ??= { native: gl.createBuffer()!, key, count: 0 });
    fill(built.native, indices);
    built.key = key;
    built.count = indices.length;
    return built;
  }
}
