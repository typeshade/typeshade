import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { agreesWithTypeScript } from '../../testing/typescript-value.js';
import type { ShaderType } from '../../core/ir/types.js';
import { f32T, i32T, typeKey, vec2fT } from '../../core/ir/types.js';
import { functionValueStructName } from './function-values/registry.js';
import { optionalStructName } from './optional/registry.js';
import { unionStructName } from './union/registry.js';

const struct = (name: string): ShaderType => ({ kind: 'struct', name });
const array = (elem: ShaderType, size: number): ShaderType => ({ kind: 'array', elem, size });

const NAMES = [
  ...['A', 'B', 'C', 'A_B', 'B_C', 'A_', '_A', 'A__B', 'n3_A', 'n3_A_B', 'x6_A', 'f32_i32'],
  ...[
    'vec2_f32',
    'array_f32_2',
    'struct_A',
    'rest',
    'o1',
    'u41_',
    '가',
    '나',
    '가나',
    'A가',
    'uac00_',
  ],
];
const TYPES = [
  ...[f32T, i32T, vec2fT, array(f32T, 2), array(f32T, 3), array(array(f32T, 2), 3)],
  ...NAMES.map(struct),
  ...NAMES.map((name) => array(struct(name), 2)),
];

function expectOneNameEach(named: Iterable<readonly [name: string, key: string]>): void {
  const keys = new Map<string, string>();
  for (const [name, key] of named) {
    expect(name).toMatch(/^[A-Za-z0-9_]+$/);
    expect(`${name}: ${keys.get(name) ?? key}`).toBe(`${name}: ${key}`);
    keys.set(name, key);
  }
}

const pairs = TYPES.flatMap((a) => TYPES.map((b) => [a, b] as const));
const keyOf = (types: readonly ShaderType[]): string => types.map(typeKey).join(' ');

describe('two types never share the name of a generated struct', () => {
  it('an optional', () => {
    expectOneNameEach(TYPES.map((t) => [optionalStructName(t), typeKey(t)]));
  });

  it('a union', () => {
    expectOneNameEach([
      ...pairs.map((p) => [unionStructName(p), keyOf(p)] as const),
      ...TYPES.map((t) => [unionStructName([f32T, i32T, t]), keyOf([f32T, i32T, t])] as const),
    ]);
  });

  it('a function value', () => {
    expectOneNameEach([
      ...pairs.map(
        ([a, ret]) => [functionValueStructName({ params: [a], ret }), keyOf([a, ret])] as const,
      ),
      ...pairs.map(
        ([a, b]) =>
          [functionValueStructName({ params: [a, b], ret: f32T }), keyOf([a, b, f32T])] as const,
      ),
      ...pairs.map(
        ([ret, rest]) =>
          [
            functionValueStructName({ params: [], ret, rest }),
            `rest ${keyOf([ret, rest])}`,
          ] as const,
      ),
    ]);
  });

  it('a plain name keeps its text', () => {
    expect(optionalStructName(struct('Ray'))).toBe('__opt_Ray');
    expect(unionStructName([f32T, struct('Ray')], 1)).toBe('__union_f32_Ray_undefined');
  });
});

const optionals = (one: string, two: string): readonly [body: string, classes: string] => [
  'const h = new H(); return (h.a?.q ?? 9.) + 10. * (h.b?.q ?? 9.);',
  `class ${one} { q: f32 = 5.; }\nclass ${two} { x: f32 = 1.; q: f32 = 6.; }\n` +
    `class H { a: ${one} | undefined = new ${one}(); b: ${two} | undefined = new ${two}(); }\n`,
];

const UNIONS =
  'class A { x: f32 = 1.; }\nclass B_C { x: f32 = 2.; }\nclass A_B { x: f32 = 3.; }\nclass C { x: f32 = 4.; }\n';

describe('classes whose names join to one text are told apart, in both halves', () => {
  it('optionals of A and A_', () => {
    agreesWithTypeScript(...optionals('A', 'A_'));
  });

  it('optionals of two names in Hangul', () => {
    agreesWithTypeScript(...optionals('가', '나'));
  });

  it('an optional class named as the text of an array', () => {
    agreesWithTypeScript(
      'const h = new H(); return (h.a ?? [7., 7.])[1] + 10. * (h.b?.q ?? 9.);',
      'class array_f32_2 { q: f32 = 5.; }\n' +
        'class H { a: array<f32, 2> | undefined = [1., 2.]; b: array_f32_2 | undefined = new array_f32_2(); }\n',
    );
  });

  it('A | B_C and A_B | C', () => {
    agreesWithTypeScript(
      'const h = new H(); h.w = new B_C(); h.k = new A_B(); let r = 0.; ' +
        'if (h.w instanceof B_C) { r += h.w.x; } if (h.k instanceof A_B) { r += 10. * h.k.x; } return r;',
      `${UNIONS}class H { w: A | B_C | undefined; k: A_B | C | undefined; }\n`,
    );
  });

  it('function values over (A, B_C) and (A_B, C)', () => {
    agreesWithTypeScript(
      'let p: P = p0; let q: Q = q0; p = p1; q = q1; ' +
        'return p(new A(), new B_C()) + 100. * q(new A_B(), new C());',
      `${UNIONS}type P = (a: A, b: B_C) => f32;\ntype Q = (a: A_B, b: C) => f32;\n` +
        'function p0(a: A, b: B_C): f32 { return 0.; }\nfunction p1(a: A, b: B_C): f32 { return a.x + b.x; }\n' +
        'function q0(a: A_B, b: C): f32 { return 0.; }\nfunction q1(a: A_B, b: C): f32 { return a.x * b.x; }\n',
    );
  });

  it('function values that give T | null and T | undefined', () => {
    agreesWithTypeScript(
      'let p: P = p1; let q: Q = q1; p = p0; q = q0; const a = p(); const b = q(); ' +
        'return (a === null ? 1. : 2.) + (b === undefined ? 10. : 20.);',
      'type P = () => i32 | null;\ntype Q = () => i32 | undefined;\n' +
        'function p0(): i32 | null { return null; }\nfunction p1(): i32 | null { return 2; }\n' +
        'function q0(): i32 | undefined { return undefined; }\nfunction q1(): i32 | undefined { return 2; }\n',
    );
  });

  it('unions over arrays of f32 | null and of f32 | undefined', () => {
    agreesWithTypeScript(
      'const n: array<f32 | null, 2> = [null, 1.]; const u: array<f32 | undefined, 2> = [undefined, 1.]; ' +
        'const h = new H(); h.a = n; h.b = u; let r = 0.; ' +
        'if (typeof h.a !== "number") { r += h.a[0] === null ? 1. : 2.; } ' +
        'if (typeof h.b !== "number") { r += h.b[0] === undefined ? 10. : 20.; } return r;',
      'class H { a: array<f32 | null, 2> | f32 = 1.; b: array<f32 | undefined, 2> | f32 = 1.; }\n',
    );
  });

  it('members of one union that differ in null and undefined, which no test tells apart', () => {
    const arrays = 'array<f32 | null, 2> | array<f32 | undefined, 2> | f32';
    bothTake(
      `"use typeshade";\nclass H { b: ${arrays} = 1.; }\nexport function f(): f32 { const h = new H(); return 1.; }\n`,
    );
    const { wgsl } = compile(
      `"use typeshade";\nclass H { b: ${arrays} = 1.; }\n@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { ` +
        'const h = new H(); if (uv.x > 0.) { const xs: array<f32 | null, 2> = [null, uv.y]; h.b = xs; } ' +
        'return vec4(typeof h.b === "number" ? h.b : 0.); }\n',
    );
    expect(wgsl).toMatch(/m0: array<_opt\w*, 2>,\s+m1: array<_opt\w*, 2>,\s+m2: f32,/);
    expect(wgsl).toMatch(/_union_\w+\(0u, /);
  });

  it('uniform arrays of two classes named in Hangul, each with a wrapper of its own', () => {
    const source =
      '"use typeshade";\nclass 가 { x: f32; }\nclass 나 { x: f32; y: f32; }\n' +
      'class P { l: array<가, 4>; }\nclass Q { l: array<나, 4>; }\n' +
      'declare const a: uniform<P>;\ndeclare const b: uniform<Q>;\n' +
      '@fragment export function fs(): location<0, vec4> { return vec4(a.l[1].x + b.l[1].y); }\n';
    bothTake(source);
    const held = [...compile(source).wgsl!.matchAll(/@size\(16\) v: (.),/g)].map((m) => m[1]);
    expect(held).toEqual(['가', '나']);
  });

  it('a file read after another one that has the other union', () => {
    bothTake(
      '"use typeshade";\nclass A { x: f32 = 1.; }\nclass B_C { x: f32 = 1.; }\nclass H { w: A | B_C | undefined; }\n' +
        'export function f(): f32 { const h = new H(); return 1.; }\n',
    );
    bothTake(
      '"use typeshade";\nclass C { x: f32 = 1.; }\nclass A_B { x: f32 = 1.; }\nclass H { w: A_B | C | undefined; }\n' +
        'class B_C { h: H = new H(); }\nexport function f(): f32 { const b = new B_C(); return 1.; }\n',
    );
  });
});
