// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const DECLARES = `"use typeshade";
declare const shadowMap: texture_depth_2d_array;
declare const shadowSmp: sampler_comparison;
declare const t2: texture_2d<f32>;
declare const t2a: texture_2d_array<f32>;
declare const t2af: texture_2d_array<f32>;
declare const smp: sampler;
`;

function program(body: string): string {
  return `${DECLARES}
@fragment
export function fs(uv: location<0, vec2>, d: location<1, f32>): vec4 {
  const far = d > 30.;
  ${body}
}`;
}

function layerProgram(layer: string): string {
  return program(
    `const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, ${layer}, 0.5);\n  return vec4(s);`,
  );
}

const TS8041 = (layer: string): string =>
  `textureSampleCompareLevel layer must be an i32 or a u32; got f32. Write i32(${layer}).`;

describe('integer-written arms take the integer type of a builtin position (Rule 5.1, issue 2293)', () => {
  it.each([
    ['select(0, 1, far)', 'select(0, 1, far)'],
    ['far ? 1 : 0', 'select(0, 1, far)'],
    ['(far ? 1 : 0)', 'select(0, 1, far)'],
  ])('takes %s as the layer of textureSampleCompareLevel', (layer, wgsl) => {
    const both = bothTake(layerProgram(layer));
    expect(both.result.wgsl).toContain(`uv, ${wgsl}, 0.5)`);
    expect(both.result.wgsl).not.toMatch(/select\(0\.0, 1\.0, far\)/);
  });

  it('takes the bare 1 as before', () => {
    const both = bothTake(layerProgram('1'));
    expect(both.result.wgsl).toContain('uv, 1, 0.5)');
  });

  it('takes nested conditionals and selects', () => {
    bothTake(layerProgram('far ? (d > 60. ? 2 : 1) : 0'));
    bothTake(layerProgram('select(0, select(1, 2, d > 60.), far)'));
    bothTake(layerProgram('((far) ? (1) : (0))'));
  });

  it('emits integer arms in GLSL', () => {
    const both = bothTake(layerProgram('far ? 1 : 0'));
    const glsl = both.result.glsl;
    expect(glsl?.fragment).toContain('float((far ? 1 : 0))');
  });

  it('keeps an unannotated const initializer refused until change 0189 owns it', () => {
    bothRefuse(
      program(
        `const layer = select(0, 1, far);\n  const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, layer, 0.5);\n  return vec4(s);`,
      ),
      'TS8041',
      TS8041('layer'),
    );
  });

  it('takes a declared i32 const initializer', () => {
    bothTake(
      program(
        `const layer: i32 = select(0, 1, far);\n  const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, layer, 0.5);\n  return vec4(s);`,
      ),
    );
  });

  it('takes the layer of textureSample and textureLoad, and the level and sample index', () => {
    const sample = bothTake(program('return textureSample(t2af, smp, uv, far ? 1 : 0);'));
    expect(sample.result.wgsl).toContain('uv, select(0, 1, far))');
    const layer = bothTake(
      program('return textureLoad(t2a, vec2<i32>(1, 2), select(0, 1, far), 0);'),
    );
    expect(layer.result.wgsl).toContain('select(0, 1, far), 0u)');
    const level = bothTake(program('return textureLoad(t2, vec2<i32>(1, 2), far ? 1 : 0);'));
    expect(level.result.wgsl).toContain('select(0u, 1u, far))');
    const dims = bothTake(program('return vec4(f32(textureDimensions(t2, select(0, 1, far)).x));'));
    expect(dims.result.wgsl).toContain('select(0u, 1u, far)');
  });

  it('takes the sample index of a multisampled texture (WGSL only)', () => {
    const both = bothTake(
      `"use typeshade";
declare const tms: texture_multisampled_2d<f32>;
@fragment
export function fs(d: location<1, f32>): vec4 {
  const far = d > 30.;
  return textureLoad(tms, vec2<i32>(1, 2), far ? 1 : 0);
}`,
      { allowedWarnings: ['Backend emit failed'] },
    );
    expect(both.result.wgsl).toContain('select(0u, 1u, far))');
  });

  it('takes a texture coordinate component', () => {
    const both = bothTake(program('return textureLoad(t2, vec2<i32>(far ? 1 : 0, 2), 0);'));
    expect(both.result.wgsl).toContain('vec2<i32>(select(0, 1, far), 2)');
  });

  it('takes u32 in a bit-field position that declares u32', () => {
    const both = bothTake(`"use typeshade";
export function f(x: u32, far: bool): u32 {
  return extractBits(x, far ? 1 : 0, select(4, 8, far));
}`);
    expect(both.result.wgsl).toContain('extractBits(x, select(0u, 1u, far), select(4u, 8u, far))');
  });

  it('takes u32 for the mip level of textureLoad', () => {
    const both = bothTake(program('return textureLoad(t2, vec2<i32>(1, 2), select(0, 1, far));'));
    expect(both.result.wgsl).toMatch(/select\(0u, 1u, far\)/);
  });

  it('still refuses a negative arm (Rule 5.4)', () => {
    bothRefuse(layerProgram('far ? -1 : 0'), 'TS8041', TS8041('far ? -1 : 0'));
    bothRefuse(layerProgram('select(-1, 1, far)'), 'TS8041', TS8041('select(-1, 1, far)'));
  });

  it('still refuses an arm written as a float', () => {
    bothRefuse(layerProgram('far ? 1. : 0.'), 'TS8041', TS8041('far ? 1. : 0.'));
    bothRefuse(layerProgram('far ? 1 : 0.5'), 'TS8041', TS8041('far ? 1 : 0.5'));
  });

  it('still refuses a variable arm of another type', () => {
    bothRefuse(layerProgram('far ? d : 0'), 'TS8041', TS8041('far ? d : 0'));
  });
});
