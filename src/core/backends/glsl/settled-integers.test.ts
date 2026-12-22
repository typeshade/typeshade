// Verifies: Rule 11.12
import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { bothTake } from '../../../testing/both-halves.js';

const HELPERS = ['_idiv', '_irem', '_udiv', '_urem', '_f2i', '_f2u'];

const FS = (body: string, before = ''): string => `"use typeshade";
class U {
  a: i32
  b: i32
  c: u32
  d: u32
  x: f32
}
declare const u: uniform<U>
${before}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

function glslOf(src: string): string {
  bothTake(src);
  return (compile(src).glsl as unknown as { fragment: string }).fragment;
}

function expectBare(glsl: string): void {
  for (const helper of HELPERS) expect(glsl).not.toContain(helper);
}

function expectDefined(glsl: string): void {
  for (const helper of HELPERS)
    expect(glsl.includes(`${helper}(`)).toBe(new RegExp(`^u?int ${helper}\\(`, 'm').test(glsl));
}

describe('the GLSL writer keeps the bare operator on operands proved in range (Rule 11.12)', () => {
  const bare: Readonly<Record<string, readonly [body: string, text: string, before?: string]>> = {
    'a divisor that max() holds above zero': [
      '  const n = max(u.d, 1)\n  return vec4(f32(u.c / n + u.c % n))',
      '((u.c / n) + (u.c % n))',
    ],
    'a signed divisor that clamp() holds above zero': [
      '  const n = clamp(u.b, 2, 9)\n  return vec4(f32(u.a / n))',
      '(u.a / n)',
    ],
    'a divisor of a mask plus one': [
      '  return vec4(f32(u.c / (1 + (u.d & 7))))',
      '(u.c / (1u + (u.d & 7u)))',
    ],
    'a masked shift amount': ['  return vec4(f32(u.c >> (u.d & 15)))', '(u.c >> (u.d & 15u))'],
    'a loop counter converted, scaled and divided': [
      `  let s: u32 = 0
  for (let i: u32 = 0; i < 264; i++) { s += u32(f32(i) * 0.5) + u.c / (i + 1) }
  return vec4(f32(s))`,
      'uint((float(i) * 0.5))',
    ],
    'a compound division': [
      '  let q = u.c\n  q /= max(u.d, 1)\n  return vec4(f32(q))',
      'q /= max(u.d, 1u);',
    ],
    'an int remainder of two operands that are not negative': [
      '  return vec4(f32(clamp(u.a, 0, 99) % clamp(u.b, 1, 9)))',
      '(clamp(u.a, 0, 99) % clamp(u.b, 1, 9))',
    ],
  };
  for (const [name, [body, text, before]] of Object.entries(bare))
    it(name, () => {
      const glsl = glslOf(FS(body, before));
      expect(glsl).toContain(text);
      expectBare(glsl);
    });

  const kept: Readonly<Record<string, readonly [body: string, helper: string, before?: string]>> = {
    'a divisor that can be zero': [
      '  const n = min(u.d, 9)\n  return vec4(f32(u.c / n))',
      '_udiv(',
    ],
    'a sum that can wrap to zero': ['  return vec4(f32(u.c / (u.d + 1)))', '_udiv('],
    'a signed divisor that can be -1': ['  return vec4(f32(u.a / clamp(u.b, -3, -1)))', '_idiv('],
    'a remainder of an int that can be negative': [
      '  return vec4(f32(u.a % max(u.b, 1)))',
      '_irem(',
    ],
    'a clamped float whose source can be a NaN': [
      '  return vec4(f32(u32(clamp(uv.x, 0., 9.))))',
      '_f2u(',
    ],
    'a float past the largest u32': ['  return vec4(f32(u32(f32(u.c) * 2.)))', '_f2u('],
    'a negative float to u32': ['  return vec4(f32(u32(f32(u.c & 7) - 3.)))', '_f2u('],
    'a variable written after it was in range': [
      '  let n = max(u.d, 1)\n  if (u.x > 0.) { n = u.c }\n  return vec4(f32(u.c / n))',
      '_udiv(',
    ],
    'a counter that the loop body writes': [
      `  let s: u32 = 0
  for (let i: u32 = 1; i < 9; i++) { s += u.c / i; if (s > 5) { i = u.d } }
  return vec4(f32(s))`,
      '_udiv(',
    ],
    'a counter whose bound lets it wrap to zero': [
      `  let s: u32 = 0
  for (let i: u32 = 1; i <= u.d; i++) { s += u.c / i }
  return vec4(f32(s))`,
      '_udiv(',
    ],
    'a name that an inner scope declares again': [
      `  const n = max(u.d, 1)
  let s = u.c / n
  if (u.x > 0.) { const n = u.d + s; s += u.c / n + n }
  return vec4(f32(s))`,
      '_udiv(',
    ],
  };
  for (const [name, [body, helper, before]] of Object.entries(kept))
    it(`keeps the helper: ${name}`, () => {
      const glsl = glslOf(FS(body, before));
      expect(glsl).toContain(helper);
      expectDefined(glsl);
    });

  it('defines every helper it calls where the entry writer rebuilds the body', () => {
    const glsl = glslOf(`"use typeshade";
interface Varyings { color: location<0, vec4>; id: location<1, vec2u> }
@fragment export function fs(v: Varyings): vec4 {
  return v.color * f32(v.id.x / (1 + (v.id.y & 7)) + v.id.x % (1 + (v.id.y & 3)));
}
`);
    expectBare(glsl);
  });

  it('leaves the WGSL as it was', () => {
    const { wgsl } = compile(FS('  return vec4(f32(u.c / max(u.d, 1)))'));
    expect(wgsl).toContain('(u.c / max(u.d, 1u))');
  });
});
