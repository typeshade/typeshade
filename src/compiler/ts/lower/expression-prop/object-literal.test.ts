// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../../../core/backends/glsl.js';
import { wgslBackend } from '../../../../core/backends/wgsl.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { emitModuleLowered, type EmitPlugin } from '../../../../core/emit.js';
import type { ModuleDecl } from '../../../../core/ir/index.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const HEAD = `"use typeshade";
interface R { a: f32; b: f32 }
interface Q { p: f32; r: R }
let n: f32 = 1;
function e(): f32 | undefined { n += 10; return n; }
function g(): f32 { n *= 2; return n; }
function f(q: Q, v: f32): f32 { return q.p + q.r.a * 10 + q.r.b * 100 + v; }
function sum(r: R, z?: f32): f32 { return r.a * 100 + r.b; }
class In { r: R; constructor(r: R) { this.r = r; } }
class Out { i: In; k: f32; constructor(i: In, k: f32) { this.i = i; this.k = k; } }
`;

const ORDERS: readonly (readonly [string, string, number])[] = [
  ['a moved call first', 'const r: R = { b: e() ?? 1, a: n }; return r.a * 100 + r.b;', 1111],
  ['a moved call last', 'const r: R = { a: n, b: e() ?? 1 }; return r.a * 100 + r.b;', 111],
  ['a plain call first', 'const r: R = { b: g(), a: n }; return r.a * 100 + r.b;', 202],
  [
    'two calls in reverse order',
    'const r: R = { b: e() ?? 1, a: g() }; return r.a * 1000 + r.b;',
    22011,
  ],
  [
    'a Record',
    'const r: Record<"a" | "b", f32> = { b: e() ?? 1, a: n }; return r.a * 100 + r.b;',
    1111,
  ],
  [
    'a nested literal in an argument',
    'return n + f({ r: { b: e() ?? 1, a: n }, p: n }, e() ?? 0) * 10;',
    12421,
  ],
  [
    'fields after a spread',
    'const o: R = { a: 5, b: 6 }; const r: R = { ...o, b: e() ?? 1, a: n }; return r.a * 100 + r.b;',
    1111,
  ],
  [
    'an assignment',
    'let r: R = { a: 0, b: 0 }; r = { b: n, a: g() }; return r.a * 100 + r.b;',
    201,
  ],
  [
    'the result of an arrow function',
    'const m = (): R => { return { b: e() ?? 1, a: n }; }; const r = m(); return r.a * 100 + r.b;',
    1111,
  ],
  [
    'an argument of a constructor in an argument of a constructor',
    'const o = new Out(new In({ b: g(), a: n }), n); return o.i.r.a * 100 + o.i.r.b + o.k * 10000;',
    20202,
  ],
  [
    'a list of literals',
    'const l: array<R, 2> = [{ b: g(), a: n }, { b: g(), a: n }]; return l[0].a * 100 + l[0].b + l[1].a * 100000 + l[1].b * 1000;',
    404202,
  ],
  [
    'a loop body',
    'let v: f32 = 0; for (let i = 0; i < 2; i++) { const r: R = { b: g(), a: n }; v = v * 1000 + r.a * 100 + r.b; } return v;',
    202404,
  ],
  [
    'an arm of a choice',
    'const r: R = n > 0 ? { b: g(), a: n } : { a: g(), b: n }; return r.a * 100 + r.b;',
    202,
  ],
];

const FRAGMENT = `@fragment export function fs(): vec4 { return vec4(t(), 0., 0., 1.); }
`;

function givesEverywhere(module: ModuleDecl, want: number): void {
  const value = (m: ModuleDecl, make = compileModule): unknown =>
    (make(m).fns['fs']!() as number[])[0];
  expect(value(module)).toBe(want);
  expect(value(module, compileModuleJs as typeof compileModule)).toBe(want);
  for (const level of ['O0', 'O1', 'O2'] as const)
    expect(value(emitModuleLowered(module, wgslBackend, undefined, level).lowered)).toBe(want);
  let glsl: ModuleDecl | undefined;
  const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (glsl = m) };
  emitGlslModule(module, 'fragment', { plugins: [capture] });
  expect(value(glsl!)).toBe(want);
}

describe('the fields of an object literal run in the written order (Rule 7.9, issue 2936)', () => {
  for (const [label, body, want] of ORDERS)
    it(`${label}: the oracle, the generated CPU code, WGSL and GLSL`, () => {
      const source = `${HEAD}function t(): f32 { n = 1; ${body} }\n${FRAGMENT}`;
      givesEverywhere(bothTake(source).result.module, want);
    });
});

const OVERWRITTEN: readonly (readonly [string, string, string, number])[] = [
  ['a spread, natural order', '{ a: e() ?? 1, ...q, b: 5, c: n }', '2783', 11053],
  ['a spread, two moved calls', '{ b: e() ?? 1, a: f2() ?? 1, ...q, c: n }', '2783', 33113],
  ['a spread after the field that it replaces', '{ b: g(), a: n, ...q, c: 0 }', '2783', 23],
  ['a spread, a plain call', '{ a: g(), ...q, b: n, c: 0 }', '2783', 23],
  ['a name written twice', '{ a: 1, b: e() ?? 1, c: f2() ?? 1, c: n }', '1117', 33111],
];

describe('a value that a later field replaces still runs in its place (Rule 7.9)', () => {
  for (const [label, literal, code, want] of OVERWRITTEN)
    it(`${label}: the editor names it, and each target runs it`, () => {
      const source = `${HEAD}interface S { a: f32 }
interface T { a: f32; b: f32; c: f32 }
function f2(): f32 | undefined { n *= 3; return n; }
function t(): f32 { n = 1; const q: S = { a: 3 };
  const r: T = ${literal};
  return r.a + r.b * 10 + r.c * 1000; }
${FRAGMENT}`;
      const { result, compiler, editor } = bothHalves(source);
      expect(compiler).toEqual([]);
      expect(editor.map((d) => /^typescript (\d+):/.exec(d)?.[1])).toEqual([code]);
      givesEverywhere(result.module, want);
    });
});

const RECEIVERS: readonly (readonly [string, string, number])[] = [
  ['the result of a call', 'f({ b: g(), a: 5, c: 0 }).b', 22],
  ['a field of the literal', '({ b: g(), a: 5, c: 0 } as T).b', 22],
  ['an arm of a choice', '(n > 0 ? ({ b: g(), a: 5, c: 0 } as T) : f({ a: 0, b: 0, c: 0 })).b', 22],
  ['a list', '([{ b: g(), a: 5, c: 0 }] as array<T, 1>)[0].b', 22],
  ['a new object', 'new C({ b: g(), a: 5, c: 0 }).s', 72],
  ['a method of a new object', 'new C({ b: g(), a: 5, c: 0 }).twice()', 124],
  ['a method of a list', 'la({ b: g(), a: 5, c: 0 }).reduce((s, v) => s + v, 0)', 27],
  ['a call behind ?? too', 'f({ b: e() ?? 1, a: n, c: 0 }).b', 121],
];

describe('a literal in a receiver runs its calls once (Rule 7.9)', () => {
  for (const [label, expression, want] of RECEIVERS)
    it(`${label}: the oracle, the generated CPU code, WGSL and GLSL`, () => {
      const source = `${HEAD.replace('function f(q: Q, v: f32): f32 { return q.p + q.r.a * 10 + q.r.b * 100 + v; }\n', '')}interface T { a: f32; b: f32; c: f32 }
class C { s: f32; constructor(r: T) { this.s = r.a * 10 + r.b; } twice(): f32 { return this.s * 2; } }
function f(r: T): T { return { a: r.a + 1, b: r.b, c: r.c }; }
function la(r: T): array<f32, 3> { return [r.a, r.b, r.c]; }
function t(): f32 { n = 1; return ${expression} + n * 10; }
${FRAGMENT}`;
      givesEverywhere(bothTake(source).result.module, want);
    });
});

const TWO_PLACES: readonly (readonly [string, string, number])[] = [
  [
    'an argument of a chosen function',
    'const h: F = n > 0 ? dbl : tpl; return h(f(L)) + n * 10;',
    24,
  ],
  ['a literal for a chosen function', 'const h: G = n > 0 ? f : k; return h(L) + n * 10;', 22],
  ['two arguments', 'const h: F2 = n > 0 ? add : sub; return h(f(L), f(L)) + n * 10;', 46],
  ['a chosen function that gives nothing', 'const h: V = n > 0 ? up : down; h(f(L)); return n;', 4],
  [
    'a name before a moved argument',
    'const h: F2 = n > 0 ? add : sub; return h(n, f(L)) + n * 10;',
    23,
  ],
  [
    'a call before a moved argument',
    'const h: F2 = n > 0 ? add : sub; return h(g(), f(L)) + n * 10;',
    46,
  ],
  [
    'a default and an optional parameter',
    'const h: O = n > 0 ? low : opt; return h(n > 0 ? f(L) : 2, f(L)) + n * 10;',
    50,
  ],
  [
    'a function that writes its object',
    'const h: W = n > 0 ? store : read; return h({ b: g(), a: n }, f(L)) + n * 10;',
    48,
  ],
  [
    'an index of ??=',
    'let os: array<f32 | undefined, 2> = [undefined, 3]; os[i32(f(P)) % 2] ??= 4; return os[0] ?? 5;',
    4,
  ],
  ['the callee of a call', 'return pick(f(P))(2);', 12],
];

describe('a literal whose value is read in two places runs its calls once (Rule 7.9)', () => {
  for (const [label, body, want] of TWO_PLACES)
    it(`${label}: the oracle, the generated CPU code, WGSL and GLSL`, () => {
      const written = body.replaceAll('L', '{ b: g(), a: 5 }').replaceAll('P', '{ b: p(5), a: n }');
      const source = `"use typeshade";
interface R { a: f32; b: f32 }
type F = (z: f32) => f32;
type F2 = (y: f32, z: f32) => f32;
type G = (r: R) => f32;
type V = (z: f32) => void;
type O = (y?: f32, z?: f32) => f32;
type W = (r: R, z: f32) => f32;
let n: f32 = 1;
function g(): f32 { n *= 2; return n; }
function p(z: f32): f32 { return z * 2; }
function f(r: R): f32 { return r.b; }
function k(r: R): f32 { return r.a; }
function dbl(z: f32): f32 { return z * 2; }
function tpl(z: f32): f32 { return z * 3; }
function add(y: f32, z: f32): f32 { return y + z; }
function sub(y: f32, z: f32): f32 { return y - z; }
function low(y: f32 = 4, z: f32 = 3): f32 { return y + z * 2; }
function opt(y?: f32, z?: f32): f32 { return (y ?? 8) - (z ?? 9); }
function store(r: R, z: f32): f32 { r.a += z; return r.a + r.b; }
function read(r: R, z: f32): f32 { return r.a * z; }
function up(z: f32): void { n += z; }
function down(z: f32): void { n -= z; }
function pick(z: f32): F { return n > 0 ? (a: f32): f32 => a + z : (a: f32): f32 => a * z; }
function t(): f32 { n = 1; ${written} }
${FRAGMENT}`;
      givesEverywhere(bothTake(source).result.module, want);
    });
});

describe('a replaced value whose call only discards (Rule 7.9)', () => {
  it('keeps the call in WGSL and GLSL', () => {
    const { result, compiler, editor } = bothHalves(`"use typeshade";
interface R { a: f32; b: f32 }
function d(x: f32): f32 { if (x > 0.5) { discard; } return x; }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const r: R = { a: d(uv.x), a: 1, b: 2 };
  return vec4(r.a, r.b, 0, 1);
}
`);
    expect(compiler).toEqual([]);
    expect(editor.map((x) => /^typescript (\d+):/.exec(x)?.[1])).toEqual(['1117']);
    expect(result.wgsl).toMatch(/[^n] d\(/);
    expect(emitGlslModule(result.module, 'fragment')).toMatch(/discard/);
    expect(result.wgsl).toMatch(/discard/);
  });
});

const reordered = (literal: string): string =>
  `"${literal}" calls a function in a field, and its fields are not written in the order that the ` +
  'type declares. Here the call would run in the declared order, and TypeScript runs it in the ' +
  'written one, which is not supported yet. Write the fields in the declared order, or put the ' +
  'object in a const on a line of its own first.';

describe('a literal in a place that holds no statement (Rule 7.9, issue 2936)', () => {
  const program = (body: string, more = ''): string =>
    `${HEAD}${more}function t(): f32 { n = 1; ${body} }\n${FRAGMENT}`;

  const REFUSED: readonly (readonly [string, string, string])[] = [
    ['the body of an arrow function', '{ b: g(), a: n }', 'return sum(m());'],
    ['two calls', '{ b: g(), a: g() }', 'return sum(m());'],
  ];
  for (const [label, literal, body] of REFUSED)
    it(`refuses a call that would run out of order: ${label}`, () => {
      bothRefuse(program(`const m = (): R => (${literal}); ${body}`), 'TS8099', reordered(literal));
    });

  it('refuses a call in a field that a later one replaces', () => {
    const literal = '{ b: g(), a: 1, b: n }';
    const { compiler, editor } = bothHalves(
      program(`const m = (): R => (${literal}); return m().b;`),
    );
    const sentence = `typeshade TS8099: ${reordered(literal)}`;
    expect(compiler).toEqual([sentence]);
    expect(editor).toContain(sentence);
  });

  it('refuses it in the initializer of a class field and in the test of a loop', () => {
    const literal = '{ b: g(), a: n }';
    bothRefuse(
      program('const o = new Made(); return o.r.b;', `class Made { r: R = ${literal}; }\n`),
      'TS8099',
      reordered(literal),
    );
    bothRefuse(
      program(`let i = 0; while (sum(${literal}) < 900) { i += 1; } return n;`),
      'TS8099',
      reordered(literal),
    );
  });

  for (const [label, body, want] of [
    ['a constant beside the call', 'const m = (): R => ({ b: g(), a: 5 }); return sum(m());', 502],
    [
      'a parameter beside the call',
      'const m = (z: f32): R => ({ b: g(), a: z }); return sum(m(3));',
      302,
    ],
    ['the declared order', 'const m = (): R => ({ a: g(), b: n }); return sum(m());', 202],
  ] as const)
    it(`takes it where the order is not seen: ${label}`, () => {
      givesEverywhere(bothTake(program(body)).result.module, want);
    });
});
