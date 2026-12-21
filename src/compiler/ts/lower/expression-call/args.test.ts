// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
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

  it('takes an unannotated const initializer from its use (change 0189)', () => {
    const both = bothTake(
      program(
        `const layer = select(0, 1, far);\n  const s = textureSampleCompareLevel(shadowMap, shadowSmp, uv, layer, 0.5);\n  return vec4(s);`,
      ),
    );
    expect(both.hover('layer =')).toContain('const layer: i32');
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

  it('refuses a negative arm of a layer as a bare negative number is refused', () => {
    const whole =
      'A texture layer must be a whole number of 0 or more, got -1. WGSL rejects a fractional or ' +
      'negative one and GLSL ES 3.00 silently rounds it, so the two targets would disagree.';
    bothRefuse(layerProgram('-1'), 'TS8041', whole);
    bothRefuse(layerProgram('far ? -1 : 0'), 'TS8041', whole);
    bothRefuse(layerProgram('select(-1, 1, far)'), 'TS8041', whole);
  });

  it('refuses an arm outside the integer type of the position (Rule 5.4)', () => {
    const level = (e: string): string => program(`return textureLoad(t2, vec2<i32>(1, 2), ${e});`);
    bothRefuse(
      level('far ? -1 : 0'),
      'TS8003',
      'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).',
    );
    bothRefuse(
      level('far ? 5000000000 : 0'),
      'TS8003',
      'The value has to fit: 5000000000 is outside u32, which holds 0 to 4294967295 (§13).',
    );
    bothRefuse(
      layerProgram('far ? 3000000000 : 0'),
      'TS8003',
      'The value has to fit: 3000000000 is outside i32, which holds -2147483648 to 2147483647 (§13).',
    );
  });

  it('takes the 1d coordinate and the other integer positions of a texture builtin', () => {
    const coordinate = bothTake(
      program('return textureLoad(t1, far ? 1 : 0, 0);').replace(
        'declare const smp',
        'declare const t1: texture_1d<f32>;\ndeclare const smp',
      ),
      { allowedWarnings: ['Backend emit failed'] },
    );
    expect(coordinate.result.wgsl).toContain('textureLoad(t1, select(0, 1, far), 0u)');
    bothRefuse(
      program('return textureLoad(t1, far ? -1 : 0, 0);').replace(
        'declare const smp',
        'declare const t1: texture_1d<f32>;\ndeclare const smp',
      ),
      'TS8041',
      'A texture coordinate must be a whole number of 0 or more, got -1. WGSL rejects a ' +
        'fractional or negative one and GLSL ES 3.00 silently rounds it, so the two targets ' +
        'would disagree.',
    );
    const gather = bothTake(program('return textureGather(0, t2a, smp, uv, far ? 1 : 0);'), {
      allowedWarnings: ['Backend emit failed'],
    });
    expect(gather.result.wgsl).toContain('uv, select(0, 1, far))');
    const level = bothTake(program('return textureSampleLevel(t2a, smp, uv, far ? 1 : 0, 0.);'));
    expect(level.result.wgsl).toContain('uv, select(0, 1, far), 0.0)');
    const nested = bothTake(layerProgram('far ? (d > 60. ? 2 : 1) : 0'));
    expect(nested.result.wgsl).toContain('select(0, select(1, 2, (d > 60.0)), far)');
    const nestedSelect = bothTake(layerProgram('select(0, select(1, 2, d > 60.), far)'));
    expect(nestedSelect.result.wgsl).toContain('select(0, select(1, 2, (d > 60.0)), far)');
  });

  it('takes the layer and the coordinate component of textureStore', () => {
    const store = (call: string): string => `"use typeshade";
declare const s2: texture_storage_2d<"rgba8unorm", "write">;
declare const s2a: texture_storage_2d_array<"rgba8unorm", "write">;
@compute([1]) export function cs(g: builtin<"global_invocation_id">): void {
  const far = g.x > 3;
  ${call}
}`;
    const layer = bothTake(store('textureStore(s2a, vec2<i32>(1, 2), far ? 1 : 0, vec4(1.));'));
    expect(layer.result.wgsl).toContain('textureStore(s2a, vec2<i32>(1, 2), select(0, 1, far),');
    const component = bothTake(store('textureStore(s2, vec2<i32>(far ? 1 : 0, 2), vec4(1.));'));
    expect(component.result.wgsl).toContain('vec2<i32>(select(0, 1, far), 2)');
    bothRefuse(
      store('textureStore(s2a, vec2<i32>(1, 2), far ? -1 : 0, vec4(1.));'),
      'TS8041',
      'A texture layer must be a whole number of 0 or more, got -1. WGSL rejects a fractional or ' +
        'negative one and GLSL ES 3.00 silently rounds it, so the two targets would disagree.',
    );
  });

  it('still refuses an arm written as a float', () => {
    bothRefuse(layerProgram('far ? 1. : 0.'), 'TS8041', TS8041('far ? 1. : 0.'));
    bothRefuse(layerProgram('far ? 1 : 0.5'), 'TS8041', TS8041('far ? 1 : 0.5'));
  });

  it('still refuses a variable arm of another type', () => {
    bothRefuse(layerProgram('far ? d : 0'), 'TS8041', TS8041('far ? d : 0'));
  });
});
