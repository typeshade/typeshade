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

const typedReceiver = (decl: string): string => `"use typeshade";
const wrapping = (a: u32, w: u32) => 3000000000 | 0;

function g(ws: array<u32, 3>): f32 {
	${decl}
	return f32(acc);
}

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	return vec4(g(array<u32, 3>(u32(1), u32(2), u32(3))), 0., 0., 1.);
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

  it.each([
    [
      'an element of a wrapping receiver',
      'const t = 3000000000 | 0; const xs = [t, t]; const acc = xs.reduce((a, x) => x, u32(0));',
    ],
    [
      'an element of a wrapping receiver joined to the accumulator',
      'const t = 3000000000 | 0; const xs = [t, t]; const acc = xs.reduce((a, x) => a | x, u32(0));',
    ],
    [
      'an element of a wrapping receiver held in let',
      'let t = 3000000000 | 0; let xs = [t, t]; const acc = xs.reduce((a, x) => x, u32(0));',
    ],
    [
      'the array parameter of a wrapping receiver',
      'const t = 3000000000 | 0; const xs = [t, t]; const acc = xs.reduce((a, x, i, arr) => arr[i], u32(0));',
    ],
  ])('refuses %s in both halves', (_name, decl) => {
    const h = bothHalves(program(decl));
    expect(stemsOf(h.compiler)).toEqual([UNPROVEN('acc', 'f32()')]);
    expect(stemsOf(h.editor)).toEqual([UNPROVEN('acc', 'f32()')]);
  });

  it.each([
    [
      'proven elements',
      'const xs = [u32(1), u32(2)]; const acc = xs.reduce((a, x) => a | x, u32(0));',
    ],
    ['the index parameter', 'const acc = words.list.reduce((a, w, i) => a + u32(i), u32(0));'],
    ['a typed u32 sum', 'const acc = words.list.reduce((a, w) => a + 3000000000, u32(0));'],
  ])('takes %s in both halves', (_name, decl) => {
    expect(bothTake(program(decl)).hover('acc')).toContain('u32');
  });

  it.each([
    ['a wrapping return', 'const acc = ws.reduce((a, w) => 3000000000 | 0, u32(0));'],
    [
      'a wrapping block return',
      'const acc = ws.reduce((a, w) => { return 3000000000 | 0; }, u32(0));',
    ],
    ['a wrapping return without an initial', 'const acc = ws.reduce((a, w) => 3000000000 | 0);'],
    ['a named wrapping callback', 'const acc = ws.reduce(wrapping, u32(0));'],
  ])('refuses %s of a typed receiver in both halves', (_name, decl) => {
    const h = bothHalves(typedReceiver(decl));
    expect(stemsOf(h.compiler)).toEqual([WRAPS('acc', 'f32()')]);
    expect(stemsOf(h.editor)).toEqual([WRAPS('acc', 'f32()')]);
  });

  it.each([
    ['a | w', 'const acc = ws.reduce((a, w) => a | w, u32(0));'],
    ['a + 3000000000', 'const acc = ws.reduce((a, w) => a + 3000000000, u32(0));'],
    ['a | w without an initial', 'const acc = ws.reduce((a, w) => a | w);'],
    ['a | arr[i]', 'const acc = ws.reduce((a, w, i, arr) => a | arr[i], u32(0));'],
  ])('takes %s of a typed receiver in both halves', (_name, decl) => {
    expect(bothTake(typedReceiver(decl)).hover('acc')).toContain('u32');
  });
});
