import type { WebGL2RenderingContext } from './gl-types.js';

const FIXED_FUNCTION = [
  'SCISSOR_TEST',
  'DEPTH_TEST',
  'STENCIL_TEST',
  'CULL_FACE',
  'BLEND',
  'DITHER',
  'SAMPLE_COVERAGE',
  'SAMPLE_ALPHA_TO_COVERAGE',
  'POLYGON_OFFSET_FILL',
] as const;

const ZEROED = [
  'UNPACK_ROW_LENGTH',
  'UNPACK_SKIP_ROWS',
  'UNPACK_SKIP_PIXELS',
  'UNPACK_SKIP_IMAGES',
  'UNPACK_IMAGE_HEIGHT',
  'PACK_ROW_LENGTH',
  'PACK_SKIP_ROWS',
  'PACK_SKIP_PIXELS',
] as const;

const MOST_PENDING_ERRORS = 16;

export const hostContexts = new WeakSet<WebGL2RenderingContext>();

export function pixelState(gl: WebGL2RenderingContext, unpackAlignment = 4): void {
  gl.disable(gl.RASTERIZER_DISCARD);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  for (const name of ZEROED) gl.pixelStorei(gl[name], 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, unpackAlignment);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
}

export function kernelState(gl: WebGL2RenderingContext, units: number, drain = true): void {
  if (drain) for (let k = 0; k < MOST_PENDING_ERRORS && gl.getError() !== gl.NO_ERROR; k++);
  pixelState(gl);
  for (const name of FIXED_FUNCTION) gl.disable(gl[name]);
  gl.colorMask(true, true, true, true);
  for (let unit = 0; unit < units; unit++) gl.bindSampler(unit, null);
}
