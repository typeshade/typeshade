import type { WebGL2RenderingContext, WebGLProgram, WebGLTexture } from '../gl-types.js';

export const GUARD = '_fp64';

export function declaresGuard(
  glsl: string,
  arrays: readonly { readonly name: string }[] = [],
): boolean {
  const declared = new RegExp(`^uniform (?:\\w+ )*sampler2D ${GUARD};$`, 'm').test(glsl);
  return declared && arrays.every((a) => a.name !== GUARD);
}

export function bindGuard(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  unit: number,
  made: WebGLTexture,
): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, guardTexture(gl, made));
  gl.uniform1i(gl.getUniformLocation(program, GUARD), unit);
}

export function guardTexture(gl: WebGL2RenderingContext, t: WebGLTexture): WebGLTexture {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    0,
    0,
    0,
    1,
    1,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([255, 255, 255, 255]),
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}
