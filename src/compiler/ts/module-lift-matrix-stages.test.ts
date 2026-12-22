// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';
import { dispatchCompute } from '../../core/debug/dispatch.js';
import { runGlModel } from '../../core/testing/gl-model.js';
import { keepHelpers } from '../../core/testing/keep-helpers.js';
import { buildGlCompute } from '../../core/passes/gl-compute.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const MATRIX = 'const M = mat2x2(1., 0., 0., 0.) * 2.; const I = vec2(1.) / (M * vec2(1., 1.));';

describe('a lifted matrix constant in each stage and form (issue 2026)', () => {
  it('lifts into a vertex entry, in WGSL and in GLSL', () => {
    const { result } = bothTake(`"use typeshade";
${MATRIX}
@vertex export function vs(): vec4 { return vec4(I, 0., 1.); }
`);
    expect(result.wgsl).toMatch(/fn vs\(\)[^]*let _k_I = /);
    expect(result.wgsl).not.toMatch(/^const I\b/m);
    expect(result.glsl!.vertex).toContain('_k_I');
    expect(result.glsl!.vertex).not.toMatch(/^const \w+ I\b/m);
    expect((result.eval('vs', []) as number[]).map(Math.fround)).toEqual([0.5, Infinity, 0, 1]);
  });

  it('lifts into a compute entry, and the WebGL2 pass program agrees with the oracle', () => {
    const { result } = bothTake(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
${MATRIX}
@compute([4]) export function main(i: builtin<"local_invocation_index">) {
  out[i] = f32(i) + min(I.x, 4.) + min(I.y, 5.);
}
`);
    expect(result.wgsl).toMatch(/fn main\([^]*let _k_I = /);
    const pass = keepHelpers(buildGlCompute)(result.module, 'main');
    expect(pass.vertex).toMatch(/_k_I = /);
    const oracle = { out: [0, 0, 0, 0] };
    dispatchCompute(result.module, 'main', 1, oracle, { precision: 'f32' });
    const model = { out: [0, 0, 0, 0] };
    runGlModel(result.module, 'main', 1, model);
    expect(oracle.out).toEqual([5.5, 6.5, 7.5, 8.5]);
    expect(model.out).toEqual(oracle.out);
  });

  it('lifts into a kernel function of the fuse path, on the GPU and WebGL2 faces', () => {
    const g = hostFace(
      `"use typeshade";
${MATRIX}
export function addI(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i] + min(I.x, 4.) + min(I.y, 5.); }
}
`,
      { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse: true },
    );
    const face = g.exports?.find((e) => e.kind === 'kernel')?.face;
    for (const text of [face!.gpu!.wgsl, face!.gl!.loops[0]!.glsl]) {
      expect(text).toContain('_k_I');
      expect(text).not.toMatch(/^const \w*\s*\w+ I\b/m);
    }
  });

  it('keeps a user name _k_I apart from the lifted constant', () => {
    const { result } = bothTake(`"use typeshade";
${MATRIX}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let _k_I = uv.x + 2.;
  _k_I = _k_I + uv.y;
  return vec4(I, _k_I, 1.);
}
`);
    expect(result.wgsl).toContain('let _k_I_ = ');
    expect((result.eval('fs', [[0.5, 0.5]]) as number[]).map(Math.fround)).toEqual([
      0.5,
      Infinity,
      3,
      1,
    ]);
  });

  it('lifts into a helper that reads the constant', () => {
    const { result } = bothTake(`"use typeshade";
${MATRIX}
function h(s: f32): f32 { let t = 0.; for (let k = 0; k < 2; k++) { t += s * I.x; } return t; }
@fragment export function fs(): vec4 { return vec4(h(2.), 0., 0., 1.); }
`);
    expect(result.wgsl).toMatch(/fn h\([^]*let _k_I = /);
    expect(result.eval('fs', [])).toEqual([2, 0, 0, 1]);
  });

  it('lifts into a closure that reads the constant', () => {
    const { result } = bothTake(`"use typeshade";
${MATRIX}
@fragment export function fs(): vec4 {
  const f = (s: f32): f32 => s * I.x;
  return vec4(f(2.), f(4.), 0., 1.);
}
`);
    expect(result.wgsl).toContain('_k_I');
    expect(result.eval('fs', [])).toEqual([1, 2, 0, 1]);
  });
});
