// Verifies: Rule 11.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { hostFace } from '../../../compiler/ts/host-face.js';
import { bothTake } from '../../../testing/both-halves.js';
import type { KernelFace } from '../../host-kernel.js';
import type { KernelGlLoop } from '../../host-kernel-gl.js';

const FILE = '/app/scaled.shade.ts';

const faceOf = (source: string): KernelFace => {
  bothTake(source, { fileName: FILE });
  const exported = hostFace(source, { fileName: FILE }).exports?.find((e) => e.kind === 'kernel');
  if (exported?.kind !== 'kernel') throw new Error('the module exports no kernel');
  return exported.face;
};

const kernel = (params: string, value: string, more = ''): string => `"use typeshade";
${more}
export function scaled(ys: array<f32>, ${params}) {
  for (let i: u32 = 0; i < ys.length; i++) {
    ys[i] = ${value};
  }
}
`;

const loopOf = (source: string): KernelGlLoop & { readonly glsl: string } => {
  const face = faceOf(source);
  expect(face.noWebgl2).toBeUndefined();
  const [loop] = face.gl!.loops;
  return { ...loop!, glsl: loop!.glsl as string };
};

const uniformsOf = (loop: KernelGlLoop) =>
  loop.uniforms
    .filter((u) => u.name !== '_start')
    .map(({ name, glsl, scalar, n, word }) => [name, glsl, `${scalar}x${n}`, word]);

describe('a double parameter of a kernel function on WebGL2', () => {
  it('is two f32 uniforms, its high and its low word, that the program joins', () => {
    const loop = loopOf(kernel('by: f64', 'f32((by - 1.) * f64(ys[i]))'));
    expect(uniformsOf(loop)).toEqual([
      ['by', 'by', 'f32x1', 'high'],
      ['by', 'by_low_', 'f32x1', 'low'],
    ]);
    expect(loop.glsl).toContain('uniform float by;');
    expect(loop.glsl).toContain('uniform float by_low_;');
    expect(loop.glsl).toContain('vec2(by, by_low_)');
    expect(loop.guard).toBe(true);
  });

  it('is two vectors of f32 for a vector of doubles, joined lane by lane', () => {
    const loop = loopOf(kernel('at: vec3f64, by: f32', 'f32(at.x * at.z) * by'));
    expect(uniformsOf(loop)).toEqual([
      ['at', 'at', 'f32x3', 'high'],
      ['at', 'at_low_', 'f32x3', 'low'],
      ['by', 'by', 'f32x1', undefined],
    ]);
    expect(loop.glsl).toContain('uniform vec3 at;');
    expect(loop.glsl).toContain('uniform vec3 at_low_;');
    expect(loop.glsl).toContain('vec2(at.x, at_low_.x)');
    expect(loop.glsl).toContain('vec2(at.z, at_low_.z)');
  });

  it('gives the low word a name that nothing else in the program has', () => {
    const loop = loopOf(
      kernel('by: f64, by_low_: f32', 'f32(by) * by_low_ + by_low__', 'const by_low__: f32 = 2;'),
    );
    const names = loop.uniforms.map((u) => u.glsl);
    expect(new Set(names).size).toBe(names.length);
    expect(loop.uniforms.find((u) => u.word === 'low')?.glsl).not.toMatch(/^by_low__?$/);
    expect(loop.uniforms.find((u) => u.name === 'by_low_')?.word).toBeUndefined();
  });

  it('joins under the fresh name of a parameter that GLSL cannot spell', () => {
    const loop = loopOf(kernel('texture: f64', 'f32(texture * texture)'));
    const [high, low] = loop.uniforms.filter((u) => u.name === 'texture');
    expect(high!.glsl).not.toBe('texture');
    expect(loop.glsl).toContain(`vec2(${high!.glsl}, ${low!.glsl})`);
  });
});

describe('a kernel function on WebGL2 that computes with doubles', () => {
  it('says that its call binds the guard, and says nothing when it has no double', () => {
    expect(loopOf(kernel('by: f32', 'f32(f64(ys[i]) + f64(by))')).guard).toBe(true);
    expect(loopOf(kernel('by: f32', 'ys[i] + by')).guard).toBeUndefined();
  });

  it('reads an array of doubles at the two lanes of each element', () => {
    const loop = loopOf(kernel('xs: array<f64>', 'f32(xs[i] - 1.)'));
    expect(loop.reads.map((r) => r.param)).toEqual(['xs']);
    expect(loop.glsl).toContain('uniform highp sampler2D xs;');
  });

  it('binds an array that the author names _fp64 as an array', () => {
    const loop = loopOf(kernel('_fp64: array<f32>', '_fp64[i] * 2.'));
    expect(loop.guard).toBeUndefined();
    expect(loop.reads.map((r) => r.param)).toEqual(['_fp64']);
  });

  it('keeps off WebGL2 a loop that writes doubles, which are not 4-byte elements', () => {
    const face = faceOf(`"use typeshade";
export function twice(xs: array<f64>) {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = xs[i] * 2.;
  }
}
`);
    expect(face.gl).toBeUndefined();
    expect(face.noWebgl2).toBe('loop 1 writes "xs", whose element is not one f32, i32 or u32');
  });
});
