// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import { buildGlCompute } from '../../passes/gl-compute.js';
import { BIT_HELPER_OF } from '../glsl-bits.js';

const HELPER_CALL = new RegExp(`\\b(?:${Object.values(BIT_HELPER_OF).join('|')})\\(`);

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
  ['const K = countOneBits(7) + 1;', 'K', 'const int K = (3 + 1);', 4],
  ['const K = countOneBits(countOneBits(7));', 'K', 'const int K = 2;', 2],
  ['const K = countOneBits(vec2i(7, 1));', 'K.x', 'const ivec2 K = ivec2(3, 1);', 3],
  ['const K = extractBits(vec2i(6, 255), 0, 3);', 'K.y', 'const ivec2 K = ivec2(-2, -1);', -1],
  ['const A: i32 = 7;\nconst K = countOneBits(A);', 'K', 'const int K = 3;', 3],
  ['const K = f32(countOneBits(7));', 'K', 'const float K = float(3);', 3],
];

describe('a module constant over a bit builtin is a constant expression on GLSL (#2706)', () => {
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

describe('the neighbours keep their spelling', () => {
  it('WGSL keeps the call, which its const-expressions take', () => {
    expect(take('const K = countOneBits(7);', 'K').wgsl).toContain(
      'const K: i32 = countOneBits(7);',
    );
  });

  it('a call in a function keeps the helper', () => {
    const { glsl } = bothTake(`"use typeshade";
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f32(countOneBits(i32(p.x)))); }
`).result;
    expect(glsl!.fragment).toMatch(HELPER_CALL);
  });

  it('a constant over a builtin that GLSL has keeps the call', () => {
    expect(declarationOf(take('const K = fract(1.5);', 'K').glsl!.fragment, 'K')).toBe(
      'const float K = fract(1.5);',
    );
  });
});
