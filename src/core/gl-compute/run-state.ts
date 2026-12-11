import type { GlComputeProgram } from '../passes/gl-compute.js';
import type { PassInvocation } from '../phase-schedule.js';
import type { resolveInputs } from './inputs.js';
import type { PackBuffer } from './read-back.js';
import type { Chunk } from './record-store.js';
import type { uploadUniforms } from './uniform-buffers.js';
import type { Layered } from './word-textures.js';
import type {
  WebGL2RenderingContext,
  WebGLBuffer,
  WebGLFramebuffer,
  WebGLProgram,
  WebGLTexture,
  WebGLTransformFeedback,
} from '../gl-types.js';

export interface Inv extends PassInvocation {
  readonly index: number;
}

export interface RunContext {
  readonly gl: WebGL2RenderingContext;
  readonly p: GlComputeProgram;
  readonly W: number;
  readonly LH: number;
  readonly n: number;
  readonly workgroups: readonly [number, number, number];
  readonly memory: readonly Layered[];
  readonly words: readonly Uint32Array[];
  readonly sampled: ReturnType<typeof resolveInputs>['sampled'];
  readonly uniformBuffers: ReturnType<typeof uploadUniforms>;
  readonly chunks: readonly Chunk[];
  readonly invShape: { readonly h: number; readonly layers: number };
  readonly invTex: WebGLTexture;
  readonly guard: WebGLTexture | undefined;
  readonly perBatch: number;
  readonly tfo: WebGLTransformFeedback;
  readonly tfBuffers: readonly WebGLBuffer[];
  readonly fbo: WebGLFramebuffer;
  readonly readFbo: WebGLFramebuffer;
  readonly packBuffer: PackBuffer;
  readonly pass: WebGLProgram;
  readonly scatter: WebGLProgram;
  readonly ctl: WebGLBuffer;
  readonly resume: () => void;
  readonly lens: Uint32Array;
}

export interface RunState extends RunContext {
  slots: number;
  keys: Uint32Array;
  pending: boolean;
  first: boolean;
  readonly dirty: Set<number>;
  readonly resolving: Map<number, Uint32Array>;
  readonly pcs: Uint32Array;
  readonly counts: Uint32Array;
  readonly active: Uint8Array;
  readonly control: Uint32Array;
  readonly requests: Uint32Array;
  readonly early: Uint32Array;
}
