import type { PackGlCompute } from '../../manifest-types.js';

export const GL_COMPUTE_WIDTH = 2048;

// Why: 2048 is the least `MAX_TEXTURE_SIZE` WebGL2 guarantees.
export const GL_COMPUTE_LAYER_ROWS = 2048;

export type GlComputeLayout = PackGlCompute['layout'];

export const LOG_WORDS = 16;

export const PC_WORD = 0;
export const COUNT_WORD = 1;
export const REQUEST_WORD = 2;
export const KEYS_WORD = 5;

export const GL_FIRST_PASS = 1;
export const GL_ALL_RUN = 2;

// Why: a transform feedback draw takes 64 interleaved components, as WebGL2 guarantees.
export const SLICE_TEXELS = 16;

export type GlRoot = PackGlCompute['roots'][number];
export type GlRequest = PackGlCompute['requests'][number];
export type GlComputeProgram = PackGlCompute;

export class GlComputeError extends Error {}

export type GlTexture = NonNullable<PackGlCompute['textures']>[number];

export type GlStorageTexture = NonNullable<PackGlCompute['storageTextures']>[number];
