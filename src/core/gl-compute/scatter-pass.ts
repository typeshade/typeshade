import { drawn } from './refused-draw-check.js';
import type { Inv, RunState } from './run-state.js';

function writtenRanges(s: RunState, runnable: readonly Inv[]): Map<number, [number, number]>[] {
  const { p, W, LH } = s;
  const written = p.roots.map(() => new Map<number, [number, number]>());
  for (const inv of runnable) {
    const i = inv.index;
    for (let k = 0; k < s.counts[i]!; k++) {
      const key = s.keys[i * s.slots + k]!;
      const layers = written[key >>> 28];
      if (layers === undefined) continue;
      const l = Math.floor((key & 0x0fffffff) / (W * LH));
      const range = layers.get(l);
      if (range === undefined) layers.set(l, [i, i]);
      else {
        range[0] = Math.min(range[0], i);
        range[1] = Math.max(range[1], i);
      }
    }
  }
  return written;
}

export function scatterPass(s: RunState, runnable: readonly Inv[]): void {
  const { gl, p, W } = s;
  const scatterProgram = s.scatterProgram;
  const written = writtenRanges(s, runnable);
  gl.useProgram(scatterProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(gl.getUniformLocation(scatterProgram, 'u_rec'), 0);
  gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_slots'), s.slots);
  gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  s.memory.forEach((m, r) => {
    if (written[r]!.size === 0) return;
    s.dirty.add(r);
    gl.viewport(0, 0, W, m.h);
    gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_root'), r);
    gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_mh'), m.h);
    for (const [l, [lo, hi]] of written[r]!) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, m.tex, 0, l);
      gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_layer'), l);
      for (const c of s.chunks) {
        const a = Math.max(lo, c.base);
        const b = Math.min(hi, c.base + c.count - 1);
        if (a > b) continue;
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex);
        gl.uniform1ui(gl.getUniformLocation(scatterProgram, 'u_base'), c.base);
        gl.drawArrays(gl.POINTS, a * s.slots, (b - a + 1) * s.slots);
      }
    }
  });
  drawn(gl, `${p.entry}'s scatter`);
}
