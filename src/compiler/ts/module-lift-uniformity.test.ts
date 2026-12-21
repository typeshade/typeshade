// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const TEXTURES = `declare const t: texture_2d<f32>;
declare const smp: sampler;
`;

const program = (module: string, entry: string): string =>
  `"use typeshade";\n${TEXTURES}${module}\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n${entry}\n}\n`;

describe('a guard over a lifted value, and the rewrite of derivatives (F7)', () => {
  it('keeps textureSample under a guard over a lifted constant, which is uniform', () => {
    const { result } = bothTake(
      program(
        'const K: f32 = sqrt(-1.);',
        '  if (K > 0.) { return textureSample(t, smp, uv); }\n  return vec4(0, 0, 0, 1);',
      ),
    );
    expect(result.wgsl).toMatch(/let _k_K = sqrt\(_c\d+\);\n {2}if \(\(_k_K > 0\.0\)\)/);
    expect(result.wgsl).toContain('return textureSample(t, smp, uv);');
    expect(result.wgsl).not.toContain('textureSampleGrad');
  });

  it('rewrites the sample under a guard over a lifted variable before the lift adds the assignment', () => {
    const { result } = bothTake(
      program(
        'let v: f32 = acos(1.5);',
        '  if (v > 0.) { return textureSample(t, smp, uv); }\n  return vec4(0, 0, 0, 1);',
      ),
    );
    expect(result.wgsl).toMatch(
      /v = acos\(_c\d+\);\n {2}let hoist_gx_h\d+ = dpdx\(uv\);[^]*textureSampleGrad\(t, smp, uv, hoist_gx_h\d+, hoist_gy_h\d+\)/,
    );
    expect(result.wgsl).toContain('var<private> v: f32;');
  });

  it('rewrites the sample inside a helper that reads a lifted variable and is not inlined', () => {
    const { result } = bothTake(
      program(
        `let v: f32 = acos(1.5);
function h(p: vec2): vec4 {
  let r = vec4(0, 0, 0, 1);
  for (let i = 0; i < 2; i++) { if (v > 0.) { r = textureSample(t, smp, p); } }
  return r;
}`,
        '  return h(uv);',
      ),
    );
    expect(result.wgsl).toMatch(/fn h\([^]*textureSampleGrad\(/);
    expect(result.wgsl).not.toMatch(/textureSample\(/);
    expect(result.wgsl).toMatch(
      /fn fs\([^]*\{\n(?: {2}let [^\n]*\n)* {2}v = acos\(_c\d+\);\n {2}return h\(uv\);/,
    );
  });
});
