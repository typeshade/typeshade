import { readBack } from './read-back.js';
import type { RunContext, RunState } from './run-state.js';

export async function readMemory(s: RunContext, r: number): Promise<Uint32Array> {
  s.resume();
  const { gl, W } = s;
  const { tex, h, layers } = s.memory[r]!;
  const m = new Uint32Array(s.words[r]!.length);
  const rects = Array.from({ length: layers }, (_, l) => ({ tex, layer: l, x: 0, w: W, h }));
  const data = await readBack(gl, s.readFbo, s.packBuffer, rects);
  for (let i = 0; i < m.length; i++) m[i] = data[i * 4]!;
  return m;
}

export function writeMemory(s: RunContext, r: number, m: Uint32Array): void {
  const { gl, W } = s;
  const { tex, h, layers } = s.memory[r]!;
  const data = new Uint32Array(W * h * layers);
  data.set(m);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texSubImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    0,
    0,
    0,
    W,
    h,
    layers,
    gl.RED_INTEGER,
    gl.UNSIGNED_INT,
    data,
  );
}

export function flush(s: RunState): void {
  for (const [r, m] of s.resolving) {
    writeMemory(s, r, m);
    s.dirty.add(r);
  }
  s.resolving.clear();
}
