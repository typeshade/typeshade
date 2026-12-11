import { byteSize, pack } from '../host-entry.js';
import { layoutFromPack } from '../manifest-types.js';
import type { GlComputeProgram } from '../passes/gl-compute.js';
import type { GlResources } from './resources.js';
import type { WebGL2RenderingContext, WebGLProgram } from '../gl-types.js';

export function uploadUniforms(
  gl: WebGL2RenderingContext,
  p: GlComputeProgram,
  uniformValues: Record<string, unknown>,
  pass: WebGLProgram,
  resources: GlResources,
) {
  return p.uniforms.map((u, k) => {
    const v = uniformValues[u.name];
    if (v === undefined) throw new Error(`typeshade/webgl2: no value for uniform '${u.name}'`);
    const layout = layoutFromPack(u.layout);
    const bytes = new ArrayBuffer(Math.max(16, Math.ceil(byteSize(layout, v, u.name) / 16) * 16));
    pack(new DataView(bytes), 0, layout, v, u.name);
    const buffer = resources.buffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, bytes, gl.STATIC_DRAW);
    gl.uniformBlockBinding(pass, gl.getUniformBlockIndex(pass, u.block), 2 + k);
    return buffer;
  });
}
