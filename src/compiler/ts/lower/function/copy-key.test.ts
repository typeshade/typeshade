import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { bothTake, NO_LIBRARY_WARNING } from '../../../../testing/both-halves.js';
import { compile } from '../../compile.js';

const SHAPES = `
class A_B { v: f32 = 1.; }
class C { v: f32 = 2.; }
class A { v: f32 = 3.; }
class B_C { v: f32 = 4.; }
`;
const JOINED = '<T extends A | A_B, U extends C | B_C>(x: T, y: U): f32';
const SUM = 'x.v + y.v';
const HANDED = `
type F = (y: f32) => f32;
function sq(y: f32): f32 { return y * y; }
`;

const calls = (m: string): string => `${m}(new A(), new B_C()) * 10. + ${m}(new A_B(), new C())`;

const PROGRAMS: readonly (readonly [string, string, number])[] = [
  [
    'a function whose type arguments join to one name (#3081)',
    `${SHAPES}function m${JOINED} { return ${SUM}; }
export function f(): f32 { return ${calls('m')}; }`,
    73,
  ],
  [
    'a method whose type arguments join to one name (#3081)',
    `${SHAPES}class M { m${JOINED} { return ${SUM}; } }
export function f(): f32 { const o = new M(); return ${calls('o.m')}; }`,
    73,
  ],
  [
    'a static method whose type arguments join to one name',
    `${SHAPES}class M { static m${JOINED} { return ${SUM}; } }
export function f(): f32 { return ${calls('M.m')}; }`,
    73,
  ],
  [
    'a namespace function whose type arguments join to one name',
    `${SHAPES}namespace N { export function m${JOINED} { return ${SUM}; } }
export function f(): f32 { return ${calls('N.m')}; }`,
    73,
  ],
  [
    'a local function whose type arguments join to one name',
    `${SHAPES}export function f(): f32 { const m = ${JOINED} => ${SUM}; return ${calls('m')}; }`,
    73,
  ],
  [
    'two generic functions whose names and types join to one name',
    `${SHAPES}function m${JOINED} { return ${SUM}; }
function m_A<T extends C | B_C>(y: T): f32 { return y.v * 100.; }
export function f(): f32 { return m(new A(), new B_C()) + m_A(new B_C()); }`,
    407,
  ],
  [
    'a generic function and a function with the name of its copy (#3004)',
    `${HANDED}function w<T extends f32 | i32>(g: F, n: T): f32 { return g(f32(n)); }
function w_f32(g: F, n: f32): f32 { return g(n) + 100.; }
export function f(): f32 { return w(sq, 3.) + w_f32(sq, 2.); }`,
    113,
  ],
  [
    'the same pair where the parameter types differ',
    `${HANDED}function w<T extends f32 | i32>(g: F, n: T): f32 { return g(f32(n)); }
function w_i32(g: F, n: f32): f32 { return g(n) + 100.; }
export function f(): f32 { return w_i32(sq, 2.) + w(sq, i32(3)); }`,
    113,
  ],
  [
    'a generic namespace function and a function with its emitted name (#2731)',
    `namespace N { export function g<T extends number>(x: T): f32 { return f32(x) / 2.; } }
function N_g<T extends number>(x: T): f32 { return f32(x) * 2.; }
export function f(): f32 { return N.g(1.5) + N_g(1.5) * 1000.; }`,
    3000.75,
  ],
];

describe('each copy of a function belongs to one function and one list of types', () => {
  for (const [name, body, value] of PROGRAMS) {
    it(name, () => {
      const source = `"use typeshade";\n${body}`;
      bothTake(source);
      const { module } = compile(source);
      expect(compileModule(module!).fns['f']!()).toBe(value);
    });
  }

  it('reads a narrower set of string literals with the copy of the wider one', () => {
    const source = `"use typeshade";
type K = 'a' | 'b';
function w<T extends K>(k: T): f32 { return k === 'b' ? 2. : 1.; }
export function f(): f32 { const y: K = 'b'; const a: 'a' = 'a'; return w(y) + w(a); }`;
    bothTake(source);
    expect(compileModule(compile(source).module!).fns['f']!()).toBe(3);
  });

  it('makes a copy for a key that the first one does not hold', () => {
    const source = `"use typeshade";
type K = 'a' | 'b';
type W = 'a' | 'b' | 'c';
function id<T>(v: T): T { return v; }
export function f(): f32 {
  const k: K = 'b'; const w: W = 'c'; const p = id(k); const q = id(w); const n = id(u32(7));
  return (p === 'b' ? 1. : 2.) + (q === 'c' ? 10. : 20.) + f32(n) * 100.;
}`;
    bothTake(source);
    expect(compileModule(compile(source).module!).fns['f']!()).toBe(711);
  });

  it('lets a function that takes a function call itself with a narrower literal', () => {
    const source = `"use typeshade";
${HANDED}type K = 'a' | 'b';
function w<T extends K>(g: F, k: T, n: i32): f32 {
  if (n <= 0) { return g(2.); }
  const a: 'a' = 'a';
  return 1. + w(g, a, n - 1);
}
export function f(): f32 { const y: K = 'b'; return w(sq, y, 2); }`;
    bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
    expect(compileModule(compile(source).module!).fns['f']!()).toBe(6);
  });

  it('makes one copy for two calls with the same types', () => {
    const { wgsl } = compile(`"use typeshade";
${SHAPES}function m${JOINED} { return ${SUM}; }
export function f(): f32 { return m(new A(), new C()) + m(new A(), new C()); }`);
    expect(wgsl!.match(/fn m_\w+/g)).toEqual(['fn m_A_C']);
  });
});
