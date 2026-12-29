import { drawn } from './refused-draw-check.js';
import { GUARD } from './fp64-guard.js';
import type { RunState } from './run-state.js';

export function drawPass(s: RunState, passFlags: number): void {
  const { gl, p, n, LH, pass } = s;
  const [nx, ny, nz] = s.workgroups;
  gl.useProgram(pass);
  // Why: the scatter leaves a memory layer attached and the pass reads memory, so WebGL
  // calls a draw with our framebuffer bound a feedback loop.
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.enable(gl.RASTERIZER_DISCARD);
  gl.uniformBlockBinding(pass, gl.getUniformBlockIndex(pass, '_PhCtl'), 1);
  let unit = 0;
  s.memory.forEach((m, r) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, m.tex);
    gl.bindSampler(unit, null);
    gl.uniform1i(gl.getUniformLocation(pass, `_phx_mem${String(r)}`), unit++);
  });
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, s.invTex);
  gl.bindSampler(unit, null);
  gl.uniform1i(gl.getUniformLocation(pass, '_phx_inv'), unit++);
  const recUnit = unit++;
  gl.activeTexture(gl.TEXTURE0 + recUnit);
  gl.bindSampler(recUnit, null);
  gl.uniform1i(gl.getUniformLocation(pass, '_phx_rec'), recUnit);
  if (s.guard !== undefined) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, s.guard);
    gl.bindSampler(unit, null);
    gl.uniform1i(gl.getUniformLocation(pass, GUARD), unit++);
  }
  const firstSampled = unit;
  try {
    s.sampled.forEach((t, k) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(t.target, null);
      gl.bindTexture(t.target, t.texture);
      gl.bindSampler(unit, t.sampler ?? null);
      if (t.range !== undefined) {
        gl.texParameteri(t.target, gl.TEXTURE_BASE_LEVEL, t.range.base);
        gl.texParameteri(t.target, gl.TEXTURE_MAX_LEVEL, t.range.base + t.range.count - 1);
      }
      gl.uniform1i(gl.getUniformLocation(pass, `_phx_tex${String(k)}`), unit++);
    });
    s.uniformBuffers.forEach((b, k) => gl.bindBufferBase(gl.UNIFORM_BUFFER, 2 + k, b));
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, s.tfo);
    for (const c of s.chunks) {
      gl.activeTexture(gl.TEXTURE0 + recUnit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex);
      for (let from = 0; from < c.count; from += s.perBatch) {
        const count = Math.min(s.perBatch, c.count - from);
        for (let g = 0; g < p.slices; g++) {
          gl.bindBuffer(gl.UNIFORM_BUFFER, s.ctl);
          gl.bufferData(
            gl.UNIFORM_BUFFER,
            new Uint32Array([nx, ny, nz, 0, g, n, c.base, passFlags, ...s.lens]),
            gl.DYNAMIC_DRAW,
          );
          gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, s.ctl);
          gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, s.tfBuffers[g]!);
          gl.beginTransformFeedback(gl.POINTS);
          gl.drawArrays(gl.POINTS, c.base + from, count);
          gl.endTransformFeedback();
          gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        }
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex);
        for (let g = 0; g < p.slices; g++) {
          gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, s.tfBuffers[g]!);
          for (let r = 0; r < count; r += LH) {
            gl.texSubImage3D(
              gl.TEXTURE_2D_ARRAY,
              0,
              g * p.sliceTexels,
              0,
              (from + r) / LH,
              p.sliceTexels,
              Math.min(LH, count - r),
              1,
              gl.RGBA_INTEGER,
              gl.UNSIGNED_INT,
              r * p.sliceTexels * 16,
            );
          }
        }
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      }
    }
    drawn(gl, `${p.entry}'s pass program`);
  } finally {
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.disable(gl.RASTERIZER_DISCARD);
    for (let u = firstSampled; u < unit; u++) {
      gl.bindSampler(u, null);
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(s.sampled[u - firstSampled]!.target, null);
    }
  }
}
