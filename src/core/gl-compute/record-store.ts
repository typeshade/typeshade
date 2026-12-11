import type { GlComputeProgram } from '../passes/gl-compute.js';
import { BATCH_LAYERS, shape } from './word-textures.js';
import { guardTexture } from './fp64-guard.js';
import type { GlResources } from './resources.js';
import type { WebGL2RenderingContext, WebGLTexture } from '../gl-types.js';

export interface Chunk {
  readonly base: number;
  readonly count: number;
  readonly tex: WebGLTexture;
  readonly layers: number;
}

function nearestArrayTexture(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture,
  width: number,
  height: number,
  layers: number,
): void {
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32UI, width, height, layers);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
}

export function allocateRecordStore(
  gl: WebGL2RenderingContext,
  p: GlComputeProgram,
  n: number,
  maxLayers: number,
  guarded: boolean,
  resources: GlResources,
) {
  const { width: W, layerRows: LH } = p.layout;
  const recWidth = p.slices * p.sliceTexels;
  const perChunk = LH * maxLayers;
  const chunks: Chunk[] = [];
  for (let base = 0; base < n; base += perChunk) {
    const count = Math.min(perChunk, n - base);
    const layers = Math.ceil(count / LH);
    const tex = resources.texture();
    nearestArrayTexture(gl, tex, recWidth, layers > 1 ? LH : count, layers);
    chunks.push({ base, count, tex, layers });
  }

  const invShape = shape(n, { width: W, layerRows: LH });
  const control = new Uint32Array(W * invShape.h * invShape.layers * 4);
  const invTex = resources.texture();
  nearestArrayTexture(gl, invTex, W, invShape.h, invShape.layers);
  const guard = guarded ? guardTexture(gl, resources.texture()) : undefined;

  const perBatch = Math.min(Math.min(n, perChunk), LH * BATCH_LAYERS);
  const tfo = resources.transformFeedback();
  const tfBuffers = Array.from({ length: p.slices }, () => {
    const b = resources.buffer();
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, b);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, perBatch * p.sliceTexels * 16, gl.DYNAMIC_COPY);
    return b;
  });
  gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
  return { chunks, invShape, control, invTex, guard, perBatch, tfo, tfBuffers };
}
