import type { GlBuffer } from './handles.js';
import type { GlState } from './state.js';
import type { GlValidation } from './validation.js';

export type GL = WebGL2RenderingContext;

export type GlTextureKind = 'float' | 'uint' | 'sint' | 'depth';

export interface FlatDraw {
  readonly strip: boolean;
  readonly count: number;
  readonly first: number;
  readonly baseVertex: number;
  readonly index: { buffer: GlBuffer; type: number } | undefined;
}

export interface GlPassHost {
  upload(b: GlBuffer, target: number): void;
  firstVertexLast(draw: FlatDraw): { native: WebGLBuffer; count: number };
  dataTextureOf(b: GlBuffer, size?: number): WebGLTexture;
}

export interface GlEncoderHost extends GlPassHost {
  state(): GlState;
  readonly validation: GlValidation;
}
