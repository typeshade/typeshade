import type { GlState } from './state.js';
import type { IndexSource } from './index-source.js';
import { readIndices } from './index-source.js';
import { belowZero } from '../base-vertex-text.js';

export interface BaseVertexDraw {
  readonly count: number;
  readonly first: number;
  readonly baseVertex: number;
  readonly index: IndexSource;
}

export interface Rebased {
  readonly native: WebGLBuffer;
  readonly count: number;
  readonly type: number;
}

const RESTART_32 = 0xffffffff;
const RESTART_16 = 0xffff;

function rebase(
  source: Uint16Array | Uint32Array,
  restart: number,
  baseVertex: number,
  wide: boolean,
): Uint16Array | Uint32Array {
  const out = new Uint32Array(source.length);
  let widest = 0;
  source.forEach((raw, i) => {
    if (raw === restart) {
      out[i] = RESTART_32;
      return;
    }
    const v = raw + baseVertex;
    if (v < 0) throw new TypeError(belowZero(baseVertex, raw));
    out[i] = v;
    if (v > widest) widest = v;
  });
  if (wide || widest >= RESTART_16) return out;
  return Uint16Array.from(out, (v) => (v === RESTART_32 ? RESTART_16 : v));
}

export function rebasedIndices(s: GlState, draw: BaseVertexDraw): Rebased {
  const gl = s.gl;
  const { count, first, baseVertex, index } = draw;
  const b = index.buffer;
  const wide = index.type === gl.UNSIGNED_INT;
  const key = `${String(wide)} ${String(count)} ${String(first)} ${String(baseVertex)}`;
  if (b.rebased?.key === key) return b.rebased;
  const source = readIndices(gl, index, first, count);
  const indices = rebase(source, wide ? RESTART_32 : RESTART_16, baseVertex, wide);
  const native =
    b.bytes === undefined
      ? (s.scratchIndices ??= gl.createBuffer()!)
      : (b.rebased?.native ?? gl.createBuffer()!);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, native);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  const type = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  const built = { native, key, count: indices.length, type };
  if (b.bytes !== undefined) b.rebased = built;
  return built;
}
