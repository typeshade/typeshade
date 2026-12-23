// ═══ A kernel function's loops on WebGL2 (Rule 11.8, surface §65, change 0013) ═══
//
// A loop that writes one array of 4-byte elements at exactly `i` runs on WebGL2 as a fragment
// program (`lowerKernelGl`, `core/passes/kernel-lower.ts`, through the GLSL writer's compute→fragment lowering): one
// fullscreen draw into an `R32UI` target, one texel per iteration, and a readback. Each array
// it reads is a data texture of its name, and each scalar a uniform.
//
// The target starts out holding what the array holds, so an iteration that writes nothing (a
// `continue`, which the program spells `discard`) leaves its element as it was.
//
// Like the rest of `typeshade/runtime` it imports no compiler.

import { automaticFp64Flavor } from './device-info.js';
import { packed, type EntryBinding, type Layout } from './host-entry.js';
import { GL_DISPATCH, GL_START } from './gl-host-uniforms.js';
import { LOST } from './gl-lost-context.js';
import { splitF64 } from './fp64/df64-lib/split.js';
import { bindGuard } from './gl-compute/fp64-guard.js';
import { kernelState } from './gl-default-state.js';
import { dataTextureSize, type DataTextureSize } from './gl-texture-size.js';
import { glslOf, loadGlsl, type GlText } from './gl-source.js';
import type {
  WebGL2RenderingContext,
  WebGLProgram,
  WebGLShader,
  WebGLTexture,
} from './gl-types.js';

/** One loop's program and what it reads, as the generated module writes it. */
export interface KernelGlLoop {
  /** The fragment program; the vertex stage is the runtime's fullscreen triangle. */
  readonly glsl: GlText;
  /** The array the loop writes at `i`, and its element's scalar. */
  readonly out: string;
  readonly outScalar: 'f32' | 'i32' | 'u32';
  readonly guard?: true;
  /** Each array the loop reads: its parameter, the sampler the program names it, and its layout. */
  readonly reads: readonly {
    readonly param: string;
    readonly name: string;
    readonly glsl: string;
    readonly layout: Layout & { k: 'a' };
  }[];
  /** Each loose uniform: its name, its scalar and its component count. */
  readonly uniforms: readonly {
    readonly name: string;
    readonly glsl: string;
    readonly scalar: 'f32' | 'i32' | 'u32';
    readonly n: number;
    /** An array parameter's checked element count, supplied under its authored name. */
    readonly lengthOf?: string;
    readonly word?: 'high' | 'low';
  }[];
}

const FULLSCREEN_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const programs = new WeakMap<WebGL2RenderingContext, WeakMap<KernelGlLoop, WebGLProgram>>();

/** The loop's program, compiled and linked once per context. */
export function programOf(gl: WebGL2RenderingContext, loop: KernelGlLoop): WebGLProgram {
  let own = programs.get(gl);
  if (own === undefined) programs.set(gl, (own = new WeakMap()));
  const cached = own.get(loop);
  if (cached !== undefined && gl.isProgram(cached)) return cached;
  const shader = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(`WebGL2 refused the program: ${gl.getShaderInfoLog(s) ?? ''}`);
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, shader(gl.VERTEX_SHADER, FULLSCREEN_VS));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, glslOf(loop.glsl)));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(`WebGL2 refused the program: ${gl.getProgramInfoLog(p) ?? ''}`);
  own.set(loop, p);
  return p;
}

export async function compileLoops(
  gl: WebGL2RenderingContext,
  loops: readonly KernelGlLoop[],
): Promise<void> {
  if (gl.isContextLost?.() === true) throw new TypeError(LOST);
  const emulates = loops.some((l) => l.guard === true);
  if (emulates && automaticFp64Flavor('webgl2', gl) !== 'float')
    throw new Error(
      'it computes with f64, and WebGL2 on an Apple GPU loses the low word of a double (surface §39)',
    );
  await Promise.all(loops.map((l) => loadGlsl(l.glsl)));
  for (const loop of loops) programOf(gl, loop);
}

/** A 2D-tiled data texture of `lanes`, texel `i` at `(i % W, i / W)`, as `_sfetch` reads it. */
function dataTexture(
  gl: WebGL2RenderingContext,
  lanes: Float32Array | Int32Array | Uint32Array,
  { w, h }: DataTextureSize,
): WebGLTexture {
  const [internal, format, type, Ctor] =
    lanes instanceof Float32Array
      ? [gl.R32F, gl.RED, gl.FLOAT, Float32Array]
      : lanes instanceof Int32Array
        ? [gl.R32I, gl.RED_INTEGER, gl.INT, Int32Array]
        : [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, Uint32Array];
  const data = new Ctor(w * h);
  data.set(lanes as never);
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** An array argument's lanes as its data texture holds them: a typed array of one scalar as it
 *  is, anything else packed in its storage layout and read as lanes of its texture's type, `u32`
 *  or `i32` for an integer vector (#484), `u32` for a struct with an integer field (change 0046)
 *  and `f32` for the rest. */
function lanesOf(
  name: string,
  layout: Layout & { k: 'a' },
  value: unknown,
): Float32Array | Int32Array | Uint32Array {
  if (value instanceof Float32Array || value instanceof Int32Array || value instanceof Uint32Array)
    if (layout.e.k === 's') return value;
  const b: EntryBinding = {
    name,
    group: 0,
    binding: 0,
    space: 'storage',
    writes: false,
    layout,
    s: name,
  };
  const bytes = packed(b, value);
  // A struct with a u32 or i32 field is an R32UI texture (change 0046), its float lanes read
  // back through uintBitsToFloat, so its bytes go up as they are.
  if (
    layout.e.k === 'o' &&
    layout.e.f.some(([, , l]) => l.k === 's' && (l.t === 'u32' || l.t === 'i32'))
  )
    return new Uint32Array(bytes);
  if (layout.e.k === 'v' && layout.e.t === 'u32') return new Uint32Array(bytes);
  if (layout.e.k === 'v' && layout.e.t === 'i32') return new Int32Array(bytes);
  return new Float32Array(bytes);
}

const wordsOf = (xs: number[], word: 'high' | 'low' | undefined): number[] =>
  word === undefined ? xs : Array.from(xs, (x) => splitF64(x)[word === 'high' ? 0 : 1]);

/** Run one loop over `n` iterations from `start` on WebGL2, writing its array in place. */
export function onWebgl2(
  gl: WebGL2RenderingContext,
  loop: KernelGlLoop,
  arrays: ReadonlyMap<string, unknown>,
  uniforms: ReadonlyMap<string, unknown>,
  start: number,
  step: number,
  n: number,
): void {
  if (n === 0) return;
  const { w, h } = dataTextureSize(gl, n, `The output "${loop.out}"`);
  const reads = loop.reads.map((r) => {
    const lanes = lanesOf(r.param, r.layout, arrays.get(r.param));
    return { r, lanes, size: dataTextureSize(gl, lanes.length, `The array "${r.param}"`) };
  });
  kernelState(gl, loop.reads.length + (loop.guard === true ? 2 : 1));
  gl.bindVertexArray(null);
  const program = programOf(gl, loop);
  gl.useProgram(program);
  const textures: WebGLTexture[] = [];
  reads.forEach(({ r, lanes, size }, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    textures.push(dataTexture(gl, lanes, size));
    const at = gl.getUniformLocation(program, r.glsl);
    if (at !== null) gl.uniform1i(at, unit);
  });
  for (const u of loop.uniforms) {
    const at = gl.getUniformLocation(program, u.glsl);
    if (at === null) continue;
    const v = u.name === GL_START ? start : uniforms.get(u.lengthOf ?? u.name);
    const xs = wordsOf((u.n === 1 ? [v] : v) as number[], u.word);
    if (u.scalar === 'f32') gl[`uniform${u.n}fv` as 'uniform1fv'](at, xs);
    else if (u.scalar === 'i32') gl[`uniform${u.n}iv` as 'uniform1iv'](at, xs);
    else gl[`uniform${u.n}uiv` as 'uniform1uiv'](at, xs);
  }
  if (loop.guard === true) {
    const guard = gl.createTexture()!;
    textures.push(guard);
    bindGuard(gl, program, loop.reads.length + 1, guard);
  }
  // The target: one texel per iteration, holding what the array holds there.
  const out = arrays.get(loop.out) as Float32Array | Int32Array | Uint32Array;
  const bits = new Uint32Array(out.buffer, out.byteOffset, out.length);
  const grid = new Uint32Array(w * h);
  for (let k = 0; k < n; k++) grid[k] = bits[start + k * step]!;
  gl.activeTexture(gl.TEXTURE0 + loop.reads.length);
  const target = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32UI, w, h, 0, gl.RED_INTEGER, gl.UNSIGNED_INT, grid);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const fbo = gl.createFramebuffer()!;
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error(`the R32UI target is incomplete (0x${status.toString(16)})`);
    const dispatch = gl.getUniformLocation(program, GL_DISPATCH);
    if (dispatch !== null) gl.uniform4uiv(dispatch, [n, w, 0, 0]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, w, h, gl.RED_INTEGER, gl.UNSIGNED_INT, grid);
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`WebGL2 error 0x${error.toString(16)}`);
    for (let k = 0; k < n; k++) bits[start + k * step] = grid[k]!;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(target);
    for (const t of textures) gl.deleteTexture(t);
  }
}
