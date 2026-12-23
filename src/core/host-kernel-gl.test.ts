import { describe, expect, it, vi } from 'bun:test';
import { recordingGl } from '../runtime/testing/gl-names-fixtures.js';
import type { GlSource } from './gl-source.js';
import { splitF64 } from './fp64/df64-lib/split.js';
import { compileLoops, onWebgl2, programOf, type KernelGlLoop } from './host-kernel-gl.js';

const FRAGMENT = '#version 300 es\nprecision highp float;\nvoid main() {}\n';

const loopOf = (glsl: KernelGlLoop['glsl']): KernelGlLoop => ({
  glsl,
  out: 'out',
  outScalar: 'f32',
  reads: [],
  uniforms: [],
});

const sourced = (): { source: GlSource; load: ReturnType<typeof vi.fn> } => {
  const load = vi.fn(async () => ({ g0: FRAGMENT }));
  return { source: { load, key: 'g0' }, load };
};

const sources = (calls: [string, unknown[]][]): unknown[] =>
  calls.filter(([name]) => name === 'shaderSource').map(([, args]) => args[1]);

describe('a kernel loop whose GLSL a face loads when the WebGL2 tier first runs it', () => {
  it('loads the module once, then compiles the text it holds', async () => {
    const { source, load } = sourced();
    const loop = loopOf(source);
    const { gl, calls } = recordingGl();
    expect(load).not.toHaveBeenCalled();
    await compileLoops(gl, [loop]);
    await compileLoops(gl, [loop]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(sources(calls)).toContain(FRAGMENT);
    expect(calls.filter(([name]) => name === 'linkProgram')).toHaveLength(1);
  });

  it('runs the loop on the program that the load compiled, and compiles nothing again', async () => {
    const { source } = sourced();
    const loop = loopOf(source);
    const { gl, calls } = recordingGl();
    const arrays = new Map<string, unknown>([['out', new Float32Array(3)]]);
    await compileLoops(gl, [loop]);
    const compiled = calls.length;
    onWebgl2(gl, loop, arrays, new Map(), 0, 1, 3);
    const after = calls.slice(compiled).map(([name]) => name);
    expect(after).toContain('drawArrays');
    expect(after).not.toContain('createShader');
    expect(after).not.toContain('linkProgram');
  });

  it('refuses to compile a program whose module has not loaded', () => {
    const { source, load } = sourced();
    expect(() => programOf(recordingGl().gl, loopOf(source))).toThrow(/GLSL not loaded/);
    expect(load).not.toHaveBeenCalled();
  });

  it('compiles nothing when the module fails to load', async () => {
    const { gl, calls } = recordingGl();
    const failing: GlSource = {
      load: async () => {
        throw new Error('chunk 404');
      },
      key: 'g0',
    };
    await expect(compileLoops(gl, [loopOf(failing)])).rejects.toThrow('chunk 404');
    expect(sources(calls)).toEqual([]);
  });
});

describe('a kernel loop that computes with doubles on WebGL2', () => {
  const layout = { k: 'a', n: null, st: 4, e: { k: 's', t: 'f32' } } as const;
  const loop: KernelGlLoop = {
    ...loopOf(FRAGMENT),
    guard: true,
    reads: ['a', 'b'].map((name) => ({ param: name, name, glsl: name, layout })),
    uniforms: [
      { name: 'by', glsl: 'by', scalar: 'f32', n: 1, word: 'high' },
      { name: 'by', glsl: 'by_low_', scalar: 'f32', n: 1, word: 'low' },
      { name: 'at', glsl: 'at', scalar: 'f32', n: 2, word: 'high' },
      { name: 'at', glsl: 'at_low_', scalar: 'f32', n: 2, word: 'low' },
      { name: 'k', glsl: 'k', scalar: 'f32', n: 1 },
    ],
  };
  const run = (of: KernelGlLoop) => {
    const { gl, calls } = recordingGl();
    const names = ['out', ...of.reads.map((r) => r.param)];
    const arrays = new Map<string, unknown>(names.map((n) => [n, new Float32Array(3)]));
    const values = new Map<string, unknown>([
      ['by', 0.1],
      ['at', [Math.PI, Infinity]],
      ['k', 0.5],
    ]);
    onWebgl2(gl, of, arrays, values, 0, 1, 3);
    return { gl, calls };
  };

  it('passes the two words of a double, and an f32 as it is', () => {
    const { calls } = run(loop);
    const passed = calls
      .filter(([name]) => /^uniform[12]fv$/.test(name))
      .map(([, [at, xs]]) => [(at as { at: string }).at, xs]);
    const [pi, piLow] = splitF64(Math.PI);
    expect(passed).toEqual([
      ['by', [splitF64(0.1)[0]]],
      ['by_low_', [splitF64(0.1)[1]]],
      ['at', [pi, Infinity]],
      ['at_low_', [piLow, 0]],
      ['k', [0.5]],
    ]);
  });

  it('has the guard on a unit of its own when it draws, and each array on its unit', () => {
    const { gl, calls } = run(loop);
    const bound = new Map<number, unknown>();
    const samplers = new Map<string, unknown>();
    let unit = 0;
    for (const [name, args] of calls) {
      if (name === 'drawArrays') break;
      if (name === 'activeTexture') unit = (args[0] as number) - gl.TEXTURE0;
      if (name === 'bindTexture') bound.set(unit, args[1]);
      if (name === 'uniform1i') samplers.set((args[0] as { at: string }).at, args[1]);
    }
    expect([...samplers.keys()].sort()).toEqual(['_fp64', 'a', 'b']);
    expect(new Set(samplers.values()).size).toBe(3);
    const textures = [...samplers.values()].map((at) => bound.get(at as number));
    expect(textures.every((t) => t !== null && t !== undefined)).toBe(true);
    expect(new Set(textures).size).toBe(3);
    const white = calls.filter(
      ([name, args]) => name === 'texSubImage2D' && String(args.at(-1)) === '255,255,255,255',
    );
    expect(white).toHaveLength(1);
  });

  it('deletes the texture of the guard with the others', () => {
    const count = (of: KernelGlLoop, name: string): number =>
      run(of).calls.filter(([called]) => called === name).length;
    expect(count(loop, 'deleteTexture')).toBe(count(loop, 'createTexture'));
    expect(count(loop, 'createTexture')).toBe(
      count({ ...loop, guard: undefined }, 'createTexture') + 1,
    );
  });

  const contextOf = (renderer: string) => {
    const { gl, calls } = recordingGl();
    const named = new Proxy(gl, {
      get: (of, key) =>
        key === 'getParameter'
          ? () => renderer
          : (of as never as Record<string, unknown>)[key as string],
    });
    return { gl: named, linked: () => calls.filter(([name]) => name === 'linkProgram').length };
  };

  it('compiles for a GPU that keeps the low word, and not for an Apple GPU', async () => {
    const other = contextOf('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)');
    await compileLoops(other.gl, [loop]);
    expect(other.linked()).toBe(1);

    const apple = contextOf('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)');
    await expect(compileLoops(apple.gl, [loop])).rejects.toThrow(
      'it computes with f64, and WebGL2 on an Apple GPU loses the low word of a double (surface §39)',
    );
    expect(apple.linked()).toBe(0);
    await compileLoops(apple.gl, [{ ...loop, guard: undefined }]);
    expect(apple.linked()).toBe(1);
  });
});

describe('a kernel loop on WebGL2 at a limit and after a restore (#2718)', () => {
  it('compiles the program again where the context no longer has it', async () => {
    const loop = loopOf(FRAGMENT);
    let gone = false;
    const { gl, calls } = recordingGl({ isProgram: () => !gone });
    const first = programOf(gl, loop);
    expect(programOf(gl, loop)).toBe(first);
    gone = true;
    expect(programOf(gl, loop)).not.toBe(first);
    expect(calls.filter(([name]) => name === 'linkProgram')).toHaveLength(2);
  });

  it('refuses an output and an array that no texture holds, before it makes one', () => {
    const { gl, calls } = recordingGl({ getParameter: () => 2048 });
    const most = 2048 * 2048;
    const out = new Float32Array(most + 1);
    const run = (n: number, xs: Float32Array): void =>
      onWebgl2(
        gl,
        {
          ...loopOf(FRAGMENT),
          reads: [
            {
              param: 'xs',
              name: 'xs',
              glsl: 'xs',
              layout: { k: 'a', n: null, stride: 4, e: { k: 's', t: 'f32' } } as never,
            },
          ],
        },
        new Map([
          ['out', out],
          ['xs', xs],
        ]),
        new Map(),
        0,
        1,
        n,
      );
    expect(() => run(most + 1, new Float32Array(1))).toThrow(
      'The output "out" holds 4194305 elements of 4 bytes, and a data texture of this WebGL2 context holds at most 4194304 (MAX_TEXTURE_SIZE is 2048).',
    );
    expect(() => run(1, out)).toThrow('The array "xs" holds 4194305 elements of 4 bytes');
    expect(calls.filter(([name]) => name === 'createTexture')).toEqual([]);
    run(1, out.subarray(1));
    expect(calls.filter(([name]) => name === 'createTexture')).toHaveLength(2);
  });
});
