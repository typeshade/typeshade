import { describe, expect, it, vi } from 'bun:test';
import { recordingGl } from '../runtime/testing/gl-names-fixtures.js';
import type { GlSource } from './gl-source.js';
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
