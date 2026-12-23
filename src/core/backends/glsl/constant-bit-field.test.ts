import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { bothTake } from '../../../testing/both-halves.js';
import type { Expr } from '../../ir/nodes.js';
import { i32T, u32T, type ShaderType } from '../../ir/types.js';
import { constantBitField } from './constant-bit-field.js';

const WORDS = [0, 1, 0x80000000, 0xffffffff, 0x7fffffff, 0xdeadbeef, 0x12345678, 0xaaaaaaaa];

function asWgsl(word: number, signed: boolean, offset: number, count: number): number {
  const o = Math.min(offset, 32);
  const c = Math.min(count, 32 - o);
  const field = BigInt(word >>> 0) >> BigInt(o);
  return Number(signed ? BigInt.asIntN(c, field) : BigInt.asUintN(c, field));
}

function run(e: Expr, word: number, signed: boolean): number {
  if (e.op === 'varref') return signed ? word | 0 : word >>> 0;
  if (e.op === 'lit') return e.value as number;
  if (e.op !== 'binop') throw new Error(e.op);
  const a = run(e.a, word, signed);
  const b = run(e.b, word, signed);
  if (e.bop !== '&') expect(b > 0 && b < 32).toBe(true);
  if (e.bop === '>>') return signed ? a >> b : a >>> b;
  const bits = e.bop === '<<' ? a << b : a & b;
  return signed ? bits | 0 : bits >>> 0;
}

describe('extractBits of a constant field in shifts and a mask', () => {
  for (const [name, type, signed] of [
    ['u32', u32T, false],
    ['i32', i32T, true],
  ] as [string, ShaderType, boolean][]) {
    it(`gives WGSL's value for every field of a ${name}, and shifts by 1 to 31 only`, () => {
      const value: Expr = { op: 'varref', name: 'w', type };
      for (let offset = 0; offset <= 34; offset++) {
        for (let count = 0; count <= 34; count++) {
          const field = constantBitField(value, offset, count);
          expect(field === undefined).toBe(count === 0 || offset >= 32);
          if (field === undefined) continue;
          for (const word of WORDS)
            expect(run(field, word, signed)).toBe(asWgsl(word, signed, offset, count));
        }
      }
    });
  }
});

describe('the GLSL of extractBits', () => {
  const source = (body: string, before: string): string => `"use typeshade";
const AT = 13;
const BITS = 11;
class U {
  k: u32
  s: i32
  v: vec3u
}
declare const u: uniform<U>
${before}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(f32(${body}));
}
`;
  const glslOf = (body: string, before = ''): string => {
    bothTake(source(body, before));
    return compile(source(body, before)).glsl!.fragment!;
  };

  it('calls no helper for a constant field', () => {
    for (const [body, text] of [
      ['extractBits(u.k, 13, 11)', '((u.k >> 13u) & 2047u)'],
      ['extractBits(u.k, AT, BITS)', '((u.k >> 13u) & 2047u)'],
      ['extractBits(u.k, 0, 7)', '(u.k & 127u)'],
      ['extractBits(u.k, 21, 11)', '(u.k >> 21u)'],
      ['extractBits(u.s, 1, 4)', '((u.s << 27u) >> 28u)'],
      ['extractBits(u.v, 3, 5).x', '((u.v >> 3u) & 31u).x'],
    ] as const) {
      const glsl = glslOf(body);
      expect(glsl).toContain(text);
      expect(glsl).not.toContain('_xbits');
    }
  });

  it('keeps the helper where the run decides the field, and for an empty one', () => {
    for (const body of [
      'extractBits(u.k, u.k, 3)',
      'extractBits(u.k, 3, u.k)',
      'extractBits(u.k, 4, 0)',
    ])
      expect(glslOf(body)).toContain('uint _xbits(uint e, uint o, uint c) {');
  });

  it('keeps a call that can discard, whatever number the field comes to', () => {
    const die = 'function die(x: f32): u32 { if (x > 0.5) { discard; } return 1; }';
    for (const body of [
      'extractBits(u.k, min(die(uv.x), 0), 8)',
      'extractBits(u.k, 3, clamp(die(uv.x), 5, 5))',
    ])
      expect(glslOf(body, die)).toContain('die(uv.x)');
  });
});
