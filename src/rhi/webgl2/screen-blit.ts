import type { GlState } from './state.js';
import { drawToMultisampledScreen, resolvedScreen } from './multisampled-screen.js';

export function blitScreen(s: GlState, attachment: number, way: 'in' | 'out'): void {
  const gl = s.gl;
  const { w, h } = s.screen();
  const fbo = s.fbo;
  let resolved: WebGLTexture | undefined;
  if (way === 'out') {
    // Why: WebGL2 refuses a blit into a multisampled framebuffer, and a blit out of one that flips.
    if (s.multisampledScreen) {
      drawToMultisampledScreen(s);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      return;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + attachment);
  } else {
    if (s.multisampledScreen) resolved = resolvedScreen(s);
    else {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.readBuffer(gl.BACK);
    }
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
    const only = Array.from({ length: attachment + 1 }, (_, k) =>
      k === attachment ? gl.COLOR_ATTACHMENT0 + attachment : gl.NONE,
    );
    gl.drawBuffers(only);
  }
  gl.blitFramebuffer(0, 0, w, h, 0, h, w, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  if (resolved !== undefined) gl.deleteTexture(resolved);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
}
