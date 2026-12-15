import type { WebGLSampler, WebGLTexture } from '../gl-types.js';

export interface GlComputeInput {
  readonly workgroups: readonly [number, number, number];
  readonly memory: Readonly<Record<string, Uint32Array>>;
  readonly uniforms?: Readonly<Record<string, unknown>>;
  readonly textures?: Readonly<
    Record<
      string,
      {
        readonly texture: WebGLTexture;
        readonly sampler?: WebGLSampler | null;
        readonly range?: { readonly base: number; readonly count: number };
      }
    >
  >;
  readonly storageTextures?: Readonly<
    Record<
      string,
      {
        readonly texture: WebGLTexture;
        readonly width: number;
        readonly height: number;
        readonly layers?: number;
        readonly level?: number;
        readonly levels?: number;
      }
    >
  >;
}

export interface GlComputeReport {
  readonly passes: number;
  readonly barrierPhases: number;
}
