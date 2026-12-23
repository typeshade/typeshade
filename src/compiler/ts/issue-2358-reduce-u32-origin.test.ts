import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (decl: string): string => `"use typeshade";
class Words { list: array<vec4u, 3>; }
declare const words: uniform<Words>;
declare const big: storage<array<u32>>;
function id(x) { return x; }

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	${decl}
	return vec4(f32(acc), 0., 0., 1.);
}
`;

const typedReceiver = (decl: string): string => `"use typeshade";
const wrapping = (a: u32, w: u32) => 3000000000 | 0;
function id(x) { return x; }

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
    ['an i32 initial', 'const acc = words.list.reduce((a, w) => a | i32(w.x), i32(0));', 'i32'],
    [
      'an element of the array parameter',
      'const acc = words.list.reduce((a, w, i, arr) => a | arr[i].x, u32(0));',
      'u32',
    ],
    [
      'a large literal initial',
      'const acc = words.list.reduce((a, w) => a | w.x, u32(3000000000));',
      'u32',
    ],
  ])('takes %s in both halves', (_name, decl, type) => {
    expect(bothTake(program(decl)).hover('acc')).toContain(type);
  });

  it('takes a runtime-sized storage array in both halves', () => {
    const h = bothHalves(program('const acc = big.reduce((a, x) => a | x, u32(0));'));
    expect(h.compiler.filter((d) => !d.startsWith('typeshade TS8015'))).toEqual([]);
    expect(h.editor).toEqual([]);
    expect(h.hover('acc')).toContain('u32');
  });

  it('pins the whole remedy of the program of issue #2374 in both halves', () => {
    bothRefuse(
      `"use typeshade";
declare const words: storage<{ list: array<vec4u, 3> }, "read">;
@fragment export function fs(): location<0, vec4> {
  const acc = words.list.reduce((a, w) => a | w.x, u32(0));
  return vec4(f32(acc), 0., 0., 1.);
}
`,
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "acc" agree, so the "f32()" does not say which value it means. Write "const acc = i32(words.list.reduce((a, w) => a | w.x, u32(0)))" for the i32 value.',
    );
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

  it('refuses a division of a wrapping reduce result in both halves, and names no truncating edit (#1446)', () => {
    const h = bothHalves(
      program(
        'const acc = words.list.reduce((a, w) => 3000000000 | 0, u32(0)); const q = f32(acc / u32(7));',
      ),
    );
    const sentences = [
      WRAPS('acc', '/'),
      `${WRAPS('acc', 'f32()')} Declare "acc" with u32 or i32 to choose its value.`,
    ];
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
    ['the index parameter', 'const acc = words.list.reduce((a, w, i) => a + u32(i), u32(0));'],
    ['a typed u32 sum', 'const acc = words.list.reduce((a, w) => a + 3000000000, u32(0));'],
  ])('takes %s in both halves', (_name, decl) => {
    expect(bothTake(program(decl)).hover('acc')).toContain('u32');
  });

  it.each([
    ['a | w', 'const acc = ws.reduce((a, w) => a | w, u32(0));'],
    ['a + 3000000000', 'const acc = ws.reduce((a, w) => a + 3000000000, u32(0));'],
    ['a | w without an initial', 'const acc = ws.reduce((a, w) => a | w);'],
    ['a | arr[i]', 'const acc = ws.reduce((a, w, i, arr) => a | arr[i], u32(0));'],
    [
      'a helper with no written result',
      'function h(x: u32) { return x | u32(1); } const acc = ws.reduce((a, w) => a | h(w), u32(0));',
    ],
  ])('takes %s of a typed receiver in both halves', (_name, decl) => {
    expect(bothTake(typedReceiver(decl)).hover('acc')).toContain('u32');
  });

  const W = '(3000000000 | 0)';

  it.each([
    [
      'a reassigned accumulator parameter',
      `const acc = words.list.reduce((a, w) => { a = ${W}; return a; }, u32(0));`,
    ],
    [
      'a compound assignment to the accumulator',
      `const acc = words.list.reduce((a, w) => { a |= ${W}; return a | w.x; }, u32(0));`,
    ],
    [
      'a return through a function with no written result',
      `const acc = words.list.reduce((a, w) => id(${W}), u32(0));`,
    ],
    [
      'a return through a local function with no written result',
      `const acc = words.list.reduce((a, w) => { const f = (x) => x; return f(${W}); }, u32(0));`,
    ],
    [
      'an accumulator reassigned in a closure',
      `const acc = words.list.reduce((a, w) => { const s = () => { a = ${W}; }; s(); return a; }, u32(0));`,
    ],
    [
      'an outer accumulator reassigned in a nested callback',
      `const acc = words.list.reduce((a, w) => words.list.reduce((b, c) => { a = ${W}; return b; }, u32(0)) | a, u32(0));`,
    ],
    [
      'a local held from a function with no written result',
      `const acc = words.list.reduce((a, w) => { const v = id(${W}); return v; }, u32(0));`,
    ],
    [
      'a function expression that reassigns its accumulator',
      `const acc = words.list.reduce(function (a, w) { a = ${W}; return a; }, u32(0));`,
    ],
  ])('refuses %s in both halves', (_name, decl) => {
    const h = bothHalves(program(decl));
    expect(stemsOf(h.compiler)).toEqual([UNPROVEN('acc', 'f32()')]);
    expect(stemsOf(h.editor)).toEqual([UNPROVEN('acc', 'f32()')]);
  });

  it('takes a named const callback in both halves', () => {
    const decl =
      'const cb = (a: u32, w: vec4u) => a | w.x; const acc = words.list.reduce(cb, u32(0));';
    expect(bothTake(program(decl)).hover('acc')).toContain('u32');
  });

  it.each([
    [
      'a typed variable initial',
      'const z: u32 = u32(0); const acc = words.list.reduce((a, w) => a | w.x, z);',
    ],
    [
      'a local array receiver',
      'const xs = [u32(1), u32(2)]; const acc = xs.reduce((a, x) => a | x, u32(0));',
    ],
    [
      'a local that is not a parameter',
      'const acc = words.list.reduce((a, w) => { let r = a; r = r | w.x; return r; }, u32(0));',
    ],
    [
      'a helper with a written result',
      'function h(x: u32): u32 { return x; } const acc = words.list.reduce((a, w) => a | h(w.x), u32(0));',
    ],
    [
      'a nested reduce',
      'const acc = words.list.reduce((a, w) => a | words.list.reduce((b, c) => b | c.y, u32(0)), u32(0));',
    ],
    [
      'a local array of the accumulator written in the callback',
      `const acc = words.list.reduce((a, w) => { const v = [a]; v[0] = ${W}; return v[0]; }, u32(0));`,
    ],
    ['a captured name', `const t = ${W}; const acc = words.list.reduce((a, w) => a | t, u32(0));`],
    [
      'a call of a declared function named as a builtin',
      `function min(x, y) { return ${W}; } const acc = words.list.reduce((a, w) => min(a, w.x), u32(0));`,
    ],
    [
      'a wrapping argument of the initial',
      `const acc = words.list.reduce((a, w) => a | w.x, u32(${W}));`,
    ],
  ])('refuses %s in both halves', (_name, decl) => {
    const h = bothHalves(program(decl));
    expect(stemsOf(h.compiler)).toEqual([UNPROVEN('acc', 'f32()')]);
    expect(stemsOf(h.editor)).toEqual([UNPROVEN('acc', 'f32()')]);
  });

  const STORED = (reader: string): string =>
    `typeshade TS8003: "3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for ${reader} does not say which value it means.`;

  it.each([
    [
      'a reassigned element parameter',
      `const acc = words.list.reduce((a, w) => { w = vec4u(${W}); return a | w.x; }, u32(0));`,
      'a component of "vec4u"',
    ],
    [
      'a named callback that reassigns its accumulator',
      `const cb = (a: u32, w: vec4u) => { a = ${W}; return a; }; const acc = words.list.reduce(cb, u32(0));`,
      '"a"',
    ],
    [
      'an alias written before the reduce',
      `const xs = [u32(1), u32(2)]; const r = xs; r[1] = ${W}; const acc = xs.reduce((a, x) => a | x, u32(0));`,
      'the elements of "r"',
    ],
    [
      'an element written before the reduce',
      `const xs = [u32(1), u32(2)]; xs[1] = ${W}; const acc = xs.reduce((a, x) => a | x, u32(0));`,
      'the elements of "xs"',
    ],
    [
      'a captured array written in the callback',
      `const xs = [u32(1)]; const acc = words.list.reduce((a, w) => { xs[0] = ${W}; return a | xs[0]; }, u32(0));`,
      'the elements of "xs"',
    ],
    [
      'a typed local reassigned in the callback',
      `const acc = words.list.reduce((a, w) => { let r: u32 = a; r = ${W}; return r; }, u32(0));`,
      '"r"',
    ],
    [
      'a call without arguments that writes a captured name',
      `let t: u32 = u32(0); function poke(): u32 { t = ${W}; return u32(0); } const acc = words.list.reduce((a, w) => a | poke() | t, u32(0));`,
      '"t"',
    ],
  ])('refuses %s at the store in both halves', (_name, decl, reader) => {
    const h = bothHalves(program(decl));
    expect(stemsOf(h.compiler)).toEqual([STORED(reader)]);
    expect(stemsOf(h.editor)).toEqual([STORED(reader)]);
  });

  it('refuses an increment of the accumulator in both halves', () => {
    const h = bothHalves(
      program('const acc = words.list.reduce((a, w) => { a++; return a | w.x; }, u32(0));'),
    );
    expect(stemsOf(h.compiler)).toEqual([UNPROVEN('acc', 'f32()')]);
    expect(stemsOf(h.editor)).toEqual([UNPROVEN('acc', 'f32()')]);
  });
});
