import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (decl: string): string => `"use typeshade";
class Words { list: array<vec4u, 3>; }
declare const words: uniform<Words>;
declare const big: storage<array<u32>>;

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	${decl}
	return vec4(f32(acc), 0., 0., 1.);
}
`;

const stemsOf = (lines: readonly string[]): string[] =>
  lines.map((l) => l.slice(0, l.indexOf(' Write "') < 0 ? undefined : l.indexOf(' Write "')));

const UNPROVEN = (name: string, use: string): string =>
  `typeshade TS8003: The compiler cannot prove that the u32 bits and the TypeScript value of "${name}" agree, so the "${use}" does not say which value it means.`;
const WRAPS = (name: string, use: string): string =>
  `typeshade TS8003: "${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "${use}" does not say which value it means.`;

describe('issue 2358 item 4: a reduce result of u32 operands', () => {
  it.each([
    ['unannotated', 'const acc = words.list.reduce((a, w) => a | w.x, u32(0));', 'u32'],
    ['annotated', 'const acc: u32 = words.list.reduce((a, w) => a | w.x, u32(0));', 'u32'],
    [
      'a typed variable initial',
      'const z: u32 = u32(0); const acc = words.list.reduce((a, w) => a | w.x, z);',
      'u32',
    ],
    ['an i32 initial', 'const acc = words.list.reduce((a, w) => a | i32(w.x), i32(0));', 'i32'],
  ])('takes %s in both halves', (_name, decl, type) => {
    expect(bothTake(program(decl)).hover('acc')).toContain(type);
  });

  it('takes a runtime-sized storage array in both halves', () => {
    const h = bothHalves(program('const acc = big.reduce((a, x) => a | x, u32(0));'));
    expect(h.compiler.filter((d) => !d.startsWith('typeshade TS8015'))).toEqual([]);
    expect(h.editor).toEqual([]);
    expect(h.hover('acc')).toContain('u32');
  });

  it('refuses an untyped initial in both halves', () => {
    bothRefuse(program('const acc = words.list.reduce((a, w) => a | w.x, 0);'), 'TS8003', [
      'Bitwise "|" needs i32 or u32 operands, got f32. Convert first, e.g. u32(a) | u32(b), or reinterpret the bits with bitcast<u32>(a).',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "acc" agree, so the "f32()" does not say which value it means.',
    ]);
  });

  it('refuses a reduce of one argument in both halves', () => {
    bothRefuse(program('const acc = words.list.reduce((a, w) => a | w.x);'), 'TS8003', [
      'Type mismatch: cannot bitwise vec4u and u32. A vector combines with a scalar of its element type only through + - * / %; splat the scalar with vec4u(x) to get a vector.',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "acc" agree, so the "f32()" does not say which value it means.',
    ]);
  });

  it.each([
    [
      'an unproven return of an expression body',
      'const acc = words.list.reduce((a, w) => a + (3000000000 | 0), u32(0));',
      UNPROVEN('acc', 'f32()'),
    ],
    [
      'an unproven return of a block body',
      'const acc = words.list.reduce((a, w) => { return a + (3000000000 | 0); }, u32(0));',
      UNPROVEN('acc', 'f32()'),
    ],
    [
      'a parenthesised wrapping return',
      'const acc = words.list.reduce((a, w) => (3000000000 | 0), u32(0));',
      WRAPS('acc', 'f32()'),
    ],
    [
      'a bare wrapping return',
      'const acc = words.list.reduce((a, w) => 3000000000 | 0, u32(0));',
      WRAPS('acc', 'f32()'),
    ],
    [
      'a nested reduce with an unproven inner return',
      'const acc = words.list.reduce((a, w) => a + words.list.reduce((b, c) => 3000000000 | 0, u32(0)), u32(0));',
      UNPROVEN('acc', 'f32()'),
    ],
  ])('refuses %s in both halves', (_name, decl, sentence) => {
    const h = bothHalves(program(decl));
    expect(stemsOf(h.compiler)).toEqual([sentence]);
    expect(stemsOf(h.editor)).toEqual([sentence]);
  });

  it('refuses a division of a wrapping reduce result in both halves', () => {
    const h = bothHalves(
      program(
        'const acc = words.list.reduce((a, w) => 3000000000 | 0, u32(0)); const q = f32(acc / u32(7));',
      ),
    );
    const sentences = [WRAPS('acc', '/'), WRAPS('acc', 'f32()')];
    expect(stemsOf(h.compiler)).toEqual(sentences);
    expect(stemsOf(h.editor)).toEqual(sentences);
  });
});
