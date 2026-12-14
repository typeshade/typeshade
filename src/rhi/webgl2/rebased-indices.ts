import type { GlState } from './state.js';
import type { GL } from './types.js';
import type { RebasedEntry } from './handles.js';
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

const MOST_REBASED = 8;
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
  const cached = b.rebased.get(key);
  if (cached?.valid === true) return cached;
  const source = readIndices(gl, index, first, count);
  const indices = rebase(source, wide ? RESTART_32 : RESTART_16, baseVertex, wide);
  const type = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  if (b.bytes === undefined) {
    const scratch = (s.scratchIndices ??= gl.createBuffer()!);
    upload(gl, scratch, indices);
    return { native: scratch, count: indices.length, type };
  }
  const entry = cached ?? { native: makeRoom(gl, b.rebased), count: 0, type, valid: true };
  upload(gl, entry.native, indices);
  entry.count = indices.length;
  entry.type = type;
  entry.valid = true;
  b.rebased.set(key, entry);
  return entry;
}

function upload(gl: GL, native: WebGLBuffer, indices: Uint16Array | Uint32Array): void {
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, native);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
}

function makeRoom(gl: GL, entries: Map<string, RebasedEntry>): WebGLBuffer {
  if (entries.size >= MOST_REBASED) {
    const [oldest, entry] = entries.entries().next().value!;
    gl.deleteBuffer(entry.native);
    entries.delete(oldest);
  }
  return gl.createBuffer()!;
}
