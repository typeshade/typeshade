// The page side of the WebGL2 kernel arm (`gl-kernel-arm.ts`): the runtime's own loop runner,
// bundled for the browser, and one function the arm calls with a kernel call's loops, arrays,
// uniforms and ranges. Nothing from the compiler: the programs arrive emitted.

import { onWebgl2, type KernelGlLoop } from '../src/core/host-kernel-gl.js';

/** One array argument: a typed array of one scalar or of doubles, or any other value as the host
 *  holds it. */
export type KernelArray =
  | { readonly name: string; readonly scalar: 'f32' | 'i32' | 'u32'; readonly bits: number[] }
  | { readonly name: string; readonly doubles: readonly number[] }
  | { readonly name: string; readonly value: unknown };

/** One kernel call the arm asks for: its loops in order, each with its range. */
export interface KernelJob {
  readonly id: string;
  readonly loops: readonly KernelGlLoop[];
  readonly ranges: readonly { readonly start: number; readonly step: number; readonly n: number }[];
  readonly arrays: readonly KernelArray[];
  readonly uniforms: readonly (readonly [string, unknown])[];
  /** The arrays to read back, by name. */
  readonly outs: readonly string[];
  /** Leave the state a host may have left set before the call (change 0174, milestone 2). */
  readonly dirty?: boolean;
}

/** What came back: each read-back array's 32-bit words, or why the call did not run. */
export interface KernelResult {
  readonly id: string;
  readonly outs?: Record<string, number[]>;
  readonly error?: string;
}

let gl: WebGL2RenderingContext | undefined;

function hostArray(a: KernelArray): unknown {
  if ('doubles' in a) return new Float64Array(a.doubles);
  if (!('scalar' in a)) return a.value;
  const words = new Uint32Array(a.bits);
  if (a.scalar === 'f32') return new Float32Array(words.buffer);
  if (a.scalar === 'i32') return new Int32Array(words.buffer);
  return words;
}

function leaveStateSet(g: WebGL2RenderingContext): void {
  g.enable(g.SCISSOR_TEST);
  g.scissor(0, 0, 1, 1);
  g.colorMask(false, false, false, false);
  g.enable(g.RASTERIZER_DISCARD);
  g.bindBuffer(g.PIXEL_UNPACK_BUFFER, g.createBuffer());
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const sampler = g.createSampler();
  if (sampler === null) throw new Error('createSampler returned null: the context is lost');
  g.samplerParameteri(sampler, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
  for (let unit = 0; unit < 4; unit++) g.bindSampler(unit, sampler);
  g.enable(0);
}

function run(jobs: readonly KernelJob[]): { renderer: string; results: KernelResult[] } {
  if (gl === undefined) {
    const made = document.createElement('canvas').getContext('webgl2');
    if (made === null)
      throw new Error('getContext("webgl2") returned null: WebGL2 is not reachable');
    gl = made;
  }
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(
    debug === null ? gl.getParameter(gl.RENDERER) : gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
  );
  const results: KernelResult[] = [];
  for (const job of jobs) {
    try {
      if (job.dirty === true) leaveStateSet(gl);
      const arrays = new Map(job.arrays.map((a) => [a.name, hostArray(a)] as const));
      const uniforms = new Map(job.uniforms);
      job.loops.forEach((loop, j) => {
        const r = job.ranges[j]!;
        onWebgl2(gl!, loop, arrays, uniforms, r.start, r.step, r.n);
      });
      const outs: Record<string, number[]> = {};
      for (const name of job.outs) {
        const v = arrays.get(name) as Float32Array | Int32Array | Uint32Array;
        outs[name] = [...new Uint32Array(v.buffer, v.byteOffset, v.length)];
      }
      results.push({ id: job.id, outs });
    } catch (e) {
      const text = e instanceof Error ? e.message : JSON.stringify(e);
      results.push({ id: job.id, error: text });
    }
  }
  return { renderer, results };
}

(globalThis as Record<string, unknown>)['__runKernels'] = run;
