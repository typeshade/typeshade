import { compile } from '../../core/gl-compute.js';
import type { GlState } from './state.js';
import { BLIT_VS } from './blit-vertex.js';

const FLIP_FS = `#version 300 es
precision highp float;
uniform highp sampler2D d;
layout(location = 0) out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  o = texelFetch(d, ivec2(p.x, textureSize(d, 0).y - 1 - p.y), 0);
}
`;

const OFF = [
  'BLEND',
  'CULL_FACE',
  'DEPTH_TEST',
  'DITHER',
  'SAMPLE_ALPHA_TO_COVERAGE',
  'SAMPLE_COVERAGE',
  'STENCIL_TEST',
] as const;

export function drawToMultisampledScreen(s: GlState): void {
  const gl = s.gl;
  if (gl.isContextLost()) return;
  const { tex, w, h } = s.screen();
  const on = OFF.filter((name) => gl.isEnabled(gl[name]));
  const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
  const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
  const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
  gl.activeTexture(gl.TEXTURE0);
  const bound = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
  const sampler = gl.getParameter(gl.SAMPLER_BINDING) as WebGLSampler | null;

  const { polygonMode } = s;
  const mode = polygonMode && (gl.getParameter(polygonMode.POLYGON_MODE_WEBGL) as number);

  const program = compile(gl, BLIT_VS, FLIP_FS, 'the copy to the canvas');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  for (const name of on) gl.disable(gl[name]);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, 'd'), 0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.bindSampler(0, s.nearest);
  gl.bindVertexArray((s.emptyVertexArray ??= gl.createVertexArray()));
  polygonMode?.polygonModeWEBGL(gl.FRONT_AND_BACK, polygonMode.FILL_WEBGL);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  if (mode !== null) polygonMode?.polygonModeWEBGL(gl.FRONT_AND_BACK, mode);
  gl.useProgram(null);
  gl.bindVertexArray(vao);
  gl.bindTexture(gl.TEXTURE_2D, bound);
  gl.bindSampler(0, sampler);
  gl.activeTexture(active);
  for (const name of on) gl.enable(gl[name]);
  gl.viewport(viewport[0]!, viewport[1]!, viewport[2]!, viewport[3]!);
}

function screenFormat(gl: WebGL2RenderingContext): number {
  const { drawingBufferFormat } = gl as { drawingBufferFormat?: number };
  return drawingBufferFormat ?? (gl.getContextAttributes()?.alpha === false ? gl.RGB8 : gl.RGBA8);
}

export function resolvedScreen(s: GlState): WebGLTexture {
  const gl = s.gl;
  const { w, h } = s.screen();
  const bound = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, screenFormat(gl), w, h);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.readBuffer(gl.BACK);
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
  gl.bindTexture(gl.TEXTURE_2D, bound);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.blitFbo);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  return tex;
}
