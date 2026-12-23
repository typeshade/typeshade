// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { emitGlslFragment } from '../glsl.js';
import { compileModule } from '../../oracle.js';
import { buildGlCompute } from '../../passes/gl-compute.js';
import { GLSL_BIT_HELPERS, GLSL_INT_HELPERS } from '../../glsl-writer-names.js';

const HELPER_CALL = new RegExp(`\\b(?:${[...GLSL_BIT_HELPERS, ...GLSL_INT_HELPERS].join('|')})\\(`);

const take = (declaration: string, read: string) =>
  bothTake(`"use typeshade";
${declaration}
export function value(): f32 { return f32(${read}); }
declare const out: storage<array<f32>, "read_write">;
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f32(${read})); }
@compute([4]) export function cs(id: builtin<"global_invocation_id">): void { out[id.x] = f32(${read}); }
`).result;

const moduleScope = (glsl: string): string => glsl.slice(0, glsl.search(/^void main/m));

const declarationOf = (glsl: string, name: string): string =>
  moduleScope(glsl)
    .split('\n')
    .find((line) => new RegExp(`^(const )?\\w+ ${name}\\b`).test(line)) ?? '';

const CASES: readonly (readonly [string, string, string, number])[] = [
  ['const K = countOneBits(7);', 'K', 'const int K = 3;', 3],
  ['const K = countLeadingZeros(1);', 'K', 'const int K = 31;', 31],
  ['const K = countTrailingZeros(8);', 'K', 'const int K = 3;', 3],
  ['const K = reverseBits(2);', 'K', 'const int K = 1073741824;', 1073741824],
  ['const K = firstLeadingBit(-8);', 'K', 'const int K = 2;', 2],
  ['const K = firstTrailingBit(0);', 'K', 'const int K = -1;', -1],
  ['const K = extractBits(255, 0, 3);', 'K', 'const int K = -1;', -1],
  ['const K = insertBits(0, 1, 3, 1);', 'K', 'const int K = 8;', 8],
  ['const K = firstLeadingBit(u32(0));', 'K', 'const uint K = 4294967295u;', 4294967295],
  ['const K = countOneBits(7) + 1;', 'K', 'const int K = 4;', 4],
  ['const K = countOneBits(countOneBits(7));', 'K', 'const int K = 2;', 2],
  ['const K = countOneBits(vec2i(7, 1));', 'K.x', 'const ivec2 K = ivec2(3, 1);', 3],
  ['const K = extractBits(vec2i(6, 255), 0, 3);', 'K.y', 'const ivec2 K = ivec2(-2, -1);', -1],
  ['const A: i32 = 7;\nconst K = countOneBits(A);', 'K', 'const int K = 3;', 3],
  ['const K = f32(countOneBits(7));', 'K', 'const float K = 3.0;', 3],
  ['const K = countOneBits(7) % 2;', 'K', 'const int K = 1;', 1],
  ['const K = i32(-7) % 3;', 'K', 'const int K = -1;', -1],
  ['const K = extractBits(255, 0, 3) / -1;', 'K', 'const int K = 1;', 1],
  ['const K = 7 / firstLeadingBit(-1);', 'K', 'const int K = -7;', -7],
  ['const K = vec2i(7, 9) % vec2i(2, 2);', 'K.y', 'const ivec2 K = ivec2(1, 1);', 1],
  [
    'const K = countOneBits(vec3u(vec3i(-1, 2, 3)));',
    'K.x',
    'const uvec3 K = uvec3(32u, 1u, 2u);',
    32,
  ],
  ['const K = u32(2.5);', 'K', 'const uint K = 2u;', 2],
  ['const K = vec2i(vec2(-7.5, 3.5));', 'K.x', 'const ivec2 K = ivec2(-7, 3);', -7],
  ['const F: f32 = 7.0;\nconst K = countOneBits(i32(F));', 'K', 'const int K = 3;', 3],
];

describe('a module constant that GLSL spells with a helper is a constant expression (#2706)', () => {
  it.each(CASES)('%s', (declaration, read, glsl, value) => {
    const result = take(declaration, read);
    expect(compileModule(result.module).fns['value']!()).toBe(value);
    const programs = [result.glsl!.fragment, buildGlCompute(result.module, 'cs').vertex];
    for (const program of programs) expect(declarationOf(program, 'K')).toBe(glsl);
  });

  it('a module variable starts from the value', () => {
    const { glsl, wgsl } = bothTake(`"use typeshade";
let K: i32 = countOneBits(7);
@fragment export function fs(p: builtin<"position">): vec4 { K += 1; return vec4(f32(K)); }
`).result;
    expect(declarationOf(glsl!.fragment, 'K')).toBe('int K = 3;');
    expect(wgsl).toContain('countOneBits(7)');
  });
});

const LIFTED: readonly (readonly [string, string, number])[] = [
  ['vec2i(vec2(sqrt(49.0), 1.0))', 'K.x', 7],
  ['vec2i(vec2(clamp(5.0, 1.0, 3.0), 1.0))', 'K.x', 3],
  ['vec2i(vec2(fract(2.5) * 10.0, 1.0))', 'K.x', 5],
  ['vec2i(vec2(radians(180.0), 1.0))', 'K.x', 3],
  ['countOneBits(vec2i(round(vec2(6.6, 1.0))))', 'K.x', 3],
  ['vec2i(round(vec2(2.6, 3.6)))', 'K.y', 4],
  ['vec3i(cross(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0)))', 'K.z', 1],
];

describe('a vector constant over a float computation moves into the function', () => {
  it.each(LIFTED)('%s', (initializer, read, value) => {
    const result = take(`const K = ${initializer};`, read);
    expect(compileModule(result.module).fns['value']!()).toBe(value);
    const programs = [result.glsl!.fragment, buildGlCompute(result.module, 'cs').vertex];
    for (const program of programs) {
      expect(declarationOf(program, 'K')).toBe('');
      expect(program).toMatch(HELPER_CALL);
      const constants = program.split('\n').filter((line) => line.startsWith('const '));
      expect(constants.filter((line) => HELPER_CALL.test(line))).toEqual([]);
    }
  });
});

const HELD: readonly (readonly [string, number])[] = [
  ['const K = i32(round(2.6));', 3],
  ['const K = i32(sqrt(49.0));', 7],
  ['const K = i32(clamp(5.0, 1.0, 3.0));', 3],
  ['const K = i32(fract(2.5) * 10.0);', 5],
  ['const K = i32(radians(180.0));', 3],
  ['const K = countOneBits(i32(round(6.6)));', 3],
  ['const A: f32 = 0.13;\nconst K = i32(A * 900.0);', 117],
  ['const A: f32 = 0.2;\nconst B: f32 = 1.8;\nconst K = i32(A * B * 75.0);', 27],
  ['const F: f32 = 1.0;\nconst K = i32(F % 0.1 * 75.0);', 7],
  ['const F: f32 = 1.0;\nconst K = i32(ceil(F % 0.2));', 1],
  ['const A: f32 = 0.4;\nconst B: f32 = 1.8;\nconst K = i32(A * B * 75.0);', 54],
  ['const K = i32(0.13 * 900.0);', 117],
];

describe('a scalar constant over a float computation is one value (Rule 6.3, #2787)', () => {
  it.each(HELD)('%s', (declaration, value) => {
    const { module, glsl, wgsl } = take(declaration, 'K');
    expect(compileModule(module).fns['value']!()).toBe(value);
    expect(compileModule(module, { precision: 'f32' }).fns['value']!()).toBe(value);
    expect(declarationOf(glsl!.fragment, 'K')).toBe(`const int K = ${value};`);
    expect(wgsl).toContain(`const K: i32 = ${value};`);
  });
});

describe('a component that depends on the float precision is computed on the device', () => {
  it.each([
    ['const A: f32 = 0.13;\nconst K = vec2i(vec2(A * 900.0, 1.0));', 116],
    ['const A: f32 = 0.2;\nconst B: f32 = 1.8;\nconst K = vec2i(vec2(A * B * 75.0, 1.0));', 26],
    ['const F: f32 = 1.0;\nconst K = vec2i(vec2(F % 0.1 * 75.0, 1.0));', 0],
    ['const F: f32 = 1.0;\nconst K = vec2i(vec2(ceil(F % 0.2), 1.0));', 0],
    ['const A: f32 = 0.4;\nconst B: f32 = 1.8;\nconst K = vec2i(vec2(A * B * 75.0, 1.0));', 53],
  ])('%s is %d on Tint', (declaration, onDevice) => {
    const { module, glsl } = take(declaration, 'K.x');
    expect(compileModule(module).fns['value']!()).not.toBe(onDevice);
    expect(declarationOf(glsl!.fragment, 'K')).toBe('');
    expect(glsl!.fragment).toMatch(/ivec2 _k_K = _f2i\(/);
  });
});

describe('a module variable never loses its initializer without a word', () => {
  const variable = `"use typeshade";
const C = vec2i(round(vec2(2.6, 3.6)));
let K: vec2i = C;
export function h(): f32 { return f32(K.x); }
`;

  it('where no entry can assign it, the text keeps the initializer, which GLSL refuses', () => {
    const { glsl } = bothTake(variable).result;
    expect(glsl!.library).toContain('const ivec2 C = _f2i(roundEven(vec2(2.6, 3.6)));');
    expect(glsl!.library).toContain('ivec2 K = C;');
  });

  it('where the entries are left out of the text too', () => {
    const { module } = bothTake(`${variable}
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(h()); }
`).result;
    expect(emitGlslFragment(module).source).toContain('ivec2 K = C;');
  });

  it('a known value starts the variable in a library', () => {
    for (const [known, held] of [
      ['i32(2.6)', 0],
      ['i32(round(2.6))', 1],
    ] as const) {
      const { glsl } = bothTake(`"use typeshade";
const C = ${known};
let K: i32 = C % 2;
export function h(): f32 { return f32(K); }
`).result;
      expect(declarationOf(glsl!.library!, 'K')).toBe(`int K = ${held};`);
      expect(glsl!.library).not.toMatch(HELPER_CALL);
    }
  });
});

describe('the name of a moved constant is one that GLSL takes', () => {
  it.each([
    ['const _foo = vec2i(round(vec2(2.6, 1.0)));', '_foo.x', '_k_foo'],
    ['const _ = vec2i(round(vec2(2.6, 1.0)));', '_.x', '_k_value'],
    ['const K_ = vec2i(round(vec2(2.6, 1.0)));\nconst _k_K = 1;', 'K_.x + _k_K', '_k_K_'],
    [
      'const K = vec2i(round(vec2(2.6, 1.0)));\nconst _k_K = 1;\nconst _k_K_ = 2;',
      'K.x + _k_K + _k_K_',
      '_k_K_1',
    ],
  ])('%s', (declaration, read, name) => {
    const result = take(declaration, read);
    for (const program of [result.glsl!.fragment, buildGlCompute(result.module, 'cs').vertex]) {
      expect(program).toContain(`ivec2 ${name} = _f2i(`);
      expect(program).not.toMatch(/\w__\w|\w__\b/);
    }
  });
});

describe('a constant that reads a moved constant moves with it', () => {
  it('through a vector', () => {
    const { module, glsl } = take(
      'const K = vec2i(round(vec2(2.6, 3.6)));\nconst L = K + vec2i(1, 1);',
      'L.y',
    );
    expect(compileModule(module).fns['value']!()).toBe(5);
    expect(declarationOf(glsl!.fragment, 'K')).toBe('');
    expect(declarationOf(glsl!.fragment, 'L')).toBe('');
  });
});

describe('the neighbours keep their spelling', () => {
  it('WGSL keeps the call, which its const-expressions take', () => {
    expect(take('const K = countOneBits(vec2i(7, 1));', 'K.x').wgsl).toContain(
      'const K: vec2<i32> = countOneBits(vec2<i32>(7, 1));',
    );
  });

  it('a call in a function keeps the helper', () => {
    const { glsl } = bothTake(`"use typeshade";
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f32(countOneBits(i32(p.x)))); }
`).result;
    expect(glsl!.fragment).toMatch(HELPER_CALL);
  });

  it('an operator that GLSL takes in a constant expression stays', () => {
    const { glsl } = take('const K = vec2u(9, 9) / countOneBits(vec2u(7, 7));', 'K.x');
    expect(declarationOf(glsl!.fragment, 'K')).toBe(
      'const uvec2 K = (uvec2(9u, 9u) / uvec2(3u, 3u));',
    );
  });

  it('a constant over a builtin that GLSL has keeps the call', () => {
    expect(declarationOf(take('const K = fract(vec2(1.5, 2.5));', 'K.x').glsl!.fragment, 'K')).toBe(
      'const vec2 K = fract(vec2(1.5, 2.5));',
    );
  });
});
