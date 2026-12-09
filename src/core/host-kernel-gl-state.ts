const DISABLED = [
  'SCISSOR_TEST',
  'RASTERIZER_DISCARD',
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

export function defaultState(gl: WebGL2RenderingContext): void {
  for (let k = 0; k < MOST_PENDING_ERRORS && gl.getError() !== gl.NO_ERROR; k++);
  for (const name of DISABLED) gl.disable(gl[name]);
  gl.colorMask(true, true, true, true);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindVertexArray(null);
  for (const name of ZEROED) gl.pixelStorei(gl[name], 0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
}
