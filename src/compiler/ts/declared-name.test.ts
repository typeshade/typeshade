// Verifies: Rule 3.2
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { LEVELS } from '../../testing/direct-form.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/index.js';
import type { CompileOptions } from './compile.js';
import { withSharedApi } from './program/session.js';

type HostFn = (...args: number[]) => number;

function typescriptValue(source: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, HostFn> = {};
  new Function('exports', 'f32', 'i32', 'vec2', js)(
    exports,
    Math.fround,
    (v: number) => v | 0,
    (x: number, y: number) => ({ x, y }),
  );
  return exports['h']!(...args);
}

function takes(source: string, value: number, readDocument?: CompileOptions['readDocument']): void {
  const { result } = bothTake(source, {
    ...(readDocument === undefined ? {} : { compile: { readDocument } }),
    allowedWarnings: [NO_LIBRARY_WARNING],
  });
  for (const level of LEVELS) {
    const cpu = compileModule(optimizeAt(result.module, level), { gpuStubs: true });
    expect(cpu.fns['h']!(5)).toBe(value);
  }
}

function agrees(body: string, value: number): void {
  const source = `"use typeshade"\n${body}\n`;
  expect(typescriptValue(source, [5])).toBe(value);
  takes(source, value);
}

const fn = (name: string, value: string): string =>
  `function ${name}(y: f32): f32 { return ${value}; }`;
const f = (body: string): string => `export function f(x: f32): f32 { ${body} }`;
const callsF = 'export function h(x: f32): f32 { return A.f(x); }';
const callsFAndG = 'export function h(x: f32): f32 { return A.f(x) + A.g(x) * 10.; }';

const cases = (rows: Record<string, readonly [string, number]>): void => {
  for (const [title, [body, value]] of Object.entries(rows)) {
    it(title, () => agrees(body, value));
  }
};

describe('a name inside a namespace is the nearest declaration (issue #2493, Rule 3.2)', () => {
  cases({
    'calls the function of the namespace, not the one of the file': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} ${f('return k(x);')} }\n${callsF}`,
      500,
    ],
    'calls through the nested namespace, not the one of the file': [
      `namespace N { export ${fn('k', 'y + 1.')} }\nnamespace A { export namespace N { export ${fn('k', 'y * 100.')} } ${f('return N.k(x);')} }\n${callsF}`,
      500,
    ],
    'reads the constant of the namespace': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 100.; ${f('return x * K;')} }\n${callsF}`,
      500,
    ],
    'reads the constant of the nested namespace': [
      `namespace N { export const K: f32 = 1.; }\nnamespace A { export namespace N { export const K: f32 = 100.; } ${f('return x * N.K;')} }\n${callsF}`,
      500,
    ],
    'calls the function of the namespace where the file has a generic one': [
      `function k<T>(y: T): T { return y; }\nnamespace A { ${fn('k', 'y * 100.')} ${f('return k(x);')} }\n${callsF}`,
      500,
    ],
    'calls the generic function of the namespace where the file has a generic one': [
      `function k<T>(y: T): T { return y; }\nnamespace A { function k<T>(y: T, z: T): T { return z; } ${f('return k(x, 9.);')} }\n${callsF}`,
      9,
    ],
    'reads the nearest of three levels': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y + 2.')} export namespace B { ${fn('k', 'y * 100.')} export function g(x: f32): f32 { return k(x); } } ${f('return B.g(x) + k(x);')} }\n${callsF}`,
      507,
    ],
    'reads the namespace around the nested one before the file': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} export namespace B { export function g(x: f32): f32 { return k(x); } } ${f('return B.g(x);')} }\n${callsF}`,
      500,
    ],
    'reads a member of a nested namespace that has the name of the one around it': [
      `namespace A { export const K: f32 = 1.; export namespace A { export const K: f32 = 100.; } ${f('return x * A.K;')} }\n${callsF}`,
      500,
    ],
    'reads the constant of the namespace in the initializer of another': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 100.; const J: f32 = K * 2.; ${f('return x * J;')} }\n${callsF}`,
      1000,
    ],
    'reads the constant of the namespace in a default argument': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 3.; export function g(x: f32, y: f32 = K): f32 { return x * y; } }\nexport function h(x: f32): f32 { return A.g(x); }`,
      15,
    ],
    'keeps the names of the file in a default argument that a namespace call leaves out': [
      `const K: f32 = 1.;\nfunction g(x: f32, y: f32 = K): f32 { return x * y; }\nnamespace A { const K: f32 = 3.; ${f('return g(x) * K;')} }\n${callsF}`,
      15,
    ],
    'reads the bound of a loop from the namespace': [
      `const N = 2;\nnamespace A { const N = 5; ${f('let s = 0.; for (let i = 0; i < N; i++) { s += x; } return s;')} }\n${callsF}`,
      25,
    ],
    'calls a void function of the namespace': [
      `let G: f32 = 0.;\nfunction k(y: f32): void { G = y; }\nnamespace A { function k(y: f32): void { G = y * 100.; } ${f('k(x); return G;')} }\n${callsF}`,
      500,
    ],
    'infers a result from the function of the namespace': [
      `function k(y: f32): i32 { return 3; }\nnamespace A { function k(y: f32) { return y * 100.; } export function f(x: f32) { return k(x); } }\n${callsF}`,
      500,
    ],
    'reads a local before the namespace and the namespace before the file': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} export function g(x: f32): f32 { return k(x); } ${f(`${fn('k', 'y * 7.')} return k(x);`)} }\n${callsFAndG}`,
      5035,
    ],
    'reads a namespace named Math before the global one': [
      `namespace A { export namespace Math { export ${fn('sin', 'y * 100.')} export const PI: f32 = 7.; } ${f('return Math.sin(x) + Math.PI;')} }\n${callsF}`,
      507,
    ],
  });
});

describe('a member that one block of a namespace does not export stays in that block (issue #2493, Rule 3.2)', () => {
  cases({
    'for a function': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} export function g(x: f32): f32 { return k(x); } }\nnamespace A { ${f('return k(x);')} }\n${callsFAndG}`,
      5006,
    ],
    'for a constant': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 100.; export function g(x: f32): f32 { return x * K; } }\nnamespace A { ${f('return x * K;')} }\n${callsFAndG}`,
      5005,
    ],
    'for a generic function': [
      `function k<T>(y: T): T { return y; }\nnamespace A { function k<T>(y: T, z: T): T { return z; } export function g(x: f32): f32 { return k(x, 9.); } }\nnamespace A { ${f('return k(x);')} }\n${callsFAndG}`,
      95,
    ],
    'for a nested namespace': [
      `namespace N { export ${fn('k', 'y + 1.')} }\nnamespace A { namespace N { export ${fn('k', 'y * 100.')} } export function g(x: f32): f32 { return N.k(x); } }\nnamespace A { ${f('return N.k(x);')} }\n${callsFAndG}`,
      5006,
    ],
    'for a class': [
      `class C { v: f32 = 1.; }\nnamespace A { class C { v: f32 = 100.; } export function g(x: f32): f32 { const c: C = new C(); return x * c.v; } }\nnamespace A { ${f('const c: C = new C(); return x * c.v;')} }\n${callsFAndG}`,
      5005,
    ],
    'for the bound of a loop': [
      `const N = 2;\nnamespace A { const N = 5; export function g(x: f32): f32 { let s = 0.; for (let i = 0; i < N; i++) { s += x; } return s; } }\nnamespace A { ${f('let s = 0.; for (let i = 0; i < N; i++) { s += x; } return s;')} }\n${callsFAndG}`,
      260,
    ],
  });

  for (const [what, member, read, code] of [
    ['function', fn('k', 'y * 100.'), 'k(x)', 'TS8004'],
    ['constant', 'const k: f32 = 100.;', 'k * x', 'TS8022'],
  ] as const) {
    it(`and is an unknown ${what} where the file declares none`, () => {
      const { compiler, editor } = bothHalves(
        `"use typeshade"\nnamespace A { ${member} export function g(x: f32): f32 { return ${read}; } }\nnamespace A { ${f(`return ${read};`)} }\n${callsF}\n`,
      );
      expect(compiler).toHaveLength(1);
      expect(compiler[0]).toContain(`typeshade ${code}: Unknown`);
      expect(editor).toEqual([...compiler]);
    });
  }
});

describe('a member that another block of a namespace exports is visible (issue #2493, Rule 3.2)', () => {
  cases({
    'for a function': [
      `${fn('k', 'y + 1.')}\nnamespace A { export ${fn('k', 'y * 100.')} }\nnamespace A { ${f('return k(x);')} }\n${callsF}`,
      500,
    ],
    'for a constant whose type the use needs': [
      `const K: i32 = 7;\nnamespace A { export const K = 2.5; }\nnamespace A { ${f('let z = K; z += 1.; return x * z;')} }\n${callsF}`,
      17.5,
    ],
    'for a nested namespace that two blocks hold': [
      `${fn('k', 'y + 1.')}\nnamespace A { export namespace B { export ${fn('k', 'y * 100.')} } }\nnamespace A { export namespace B { export function g(x: f32): f32 { return k(x); } } ${f('return B.g(x);')} }\n${callsF}`,
      500,
    ],
    'for a nested namespace written with a dot': [
      `${fn('k', 'y + 1.')}\nnamespace A.B { export ${fn('k', 'y * 100.')} }\nnamespace A { export namespace B { export function g(x: f32): f32 { return k(x); } } ${f('return B.g(x);')} }\n${callsF}`,
      500,
    ],
    'for a class of a nested namespace that two blocks hold': [
      `class C { v: f32 = 1.; }\nnamespace A { export namespace B { export class C { v: f32 = 100.; } } }\nnamespace A { export namespace B { export function g(x: f32): f32 { const c: C = new C(); return x * c.v; } } ${f('return B.g(x);')} }\n${callsF}`,
      500,
    ],
  });
});

describe('an author name equal to an emitted name is its own declaration (issue #2493, section 2.1)', () => {
  cases({
    'next to a static function': [
      `class C { static m(y: f32): f32 { return y + 1.; } }\nnamespace A { export ${fn('C_m', 'y * 100.')} ${f('return C_m(x);')} }\n${callsF}`,
      500,
    ],
    'next to a static field that is read': [
      `class C { static t: f32 = 1.; }\nnamespace A { const C_t: f32 = 100.; ${f('return x * C_t + C.t;')} }\n${callsF}`,
      501,
    ],
    'next to a static field that is written': [
      `class C { static t: f32 = 1.; }\nnamespace A { const C_t: f32 = 100.; ${f('C.t = C.t + 1.; return x * C_t + C.t;')} }\n${callsF}`,
      502,
    ],
    'next to an enum member': [
      `enum E { a = 3, b = 2 }\nnamespace A { const E_a: f32 = 100.; ${f('return x * E_a;')} }\n${callsF}`,
      500,
    ],
    'next to a function of another namespace': [
      `namespace B { export ${fn('k', 'y + 1.')} }\nnamespace A { export ${fn('B_k', 'y * 100.')} ${f('return B_k(x);')} }\n${callsF}`,
      500,
    ],
    'next to a nested namespace of another namespace': [
      `namespace A { export namespace B { export ${fn('k', 'y + 1.')} } }\nnamespace Q { export namespace A_B { export ${fn('k', 'y * 100.')} } ${f('return A_B.k(x);')} }\nexport function h(x: f32): f32 { return Q.f(x); }`,
      500,
    ],
    'and a namespace named A_B does not read the members of A': [
      `const K: f32 = 100.;\nnamespace A_B { ${f('return x * K;')} }\nnamespace A { export const K: f32 = 1.; }\nexport function h(x: f32): f32 { return A_B.f(x) + A.K; }`,
      501,
    ],
  });
});

describe('a namespace hides a declaration of another kind (issue #2493, Rule 3.2)', () => {
  cases({
    'an enum of the file': [
      `enum E { a = 1, b = 2 }\nnamespace A { export namespace E { export const a: f32 = 100.; } ${f('return x * E.a;')} }\n${callsF}`,
      500,
    ],
    'a static field of a class of the file': [
      `class C { static t: f32 = 1.; }\nnamespace A { export namespace C { export const t: f32 = 100.; } ${f('return x * C.t;')} }\n${callsF}`,
      500,
    ],
    'a static function of a class of the file': [
      `class C { static m(y: f32): f32 { return y + 1.; } }\nnamespace A { export namespace C { export ${fn('m', 'y * 100.')} } ${f('return C.m(x);')} }\n${callsF}`,
      500,
    ],
    'a variable of the file': [
      `let K: f32 = 1.;\nnamespace A { const K: f32 = 100.; ${f('return x * K;')} }\nexport function h(x: f32): f32 { K = 2.; return A.f(x) + K; }`,
      502,
    ],
    'a constant of the file with a function': [
      `const k: f32 = 1.;\nnamespace A { ${fn('k', 'y * 100.')} ${f('return k(x);')} }\n${callsF}`,
      500,
    ],
  });
});

describe('a class reads the names of the place that declares it (issue #2493, Rule 3.2)', () => {
  cases({
    'in a method': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} export class C { v: f32 = 5.; m(): f32 { return k(this.v); } } ${f('return new C().m();')} }\n${callsF}`,
      500,
    ],
    'in a method of a generic class': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} export class C<T> { v: T; constructor(v: T) { this.v = v; } m(y: f32): f32 { return k(y); } } ${f('return new C<f32>(1.).m(x);')} }\n${callsF}`,
      500,
    ],
    'in a field initializer': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 100.; export class C { v: f32 = K; } ${f('return x * new C().v;')} }\n${callsF}`,
      500,
    ],
    'in the members a class of a namespace inherits from a class of the file': [
      `const K: f32 = 1.;\n${fn('k', 'y + 1.')}\nclass C { v: f32 = K; m(): f32 { return k(this.v); } }\nnamespace A { export const K: f32 = 100.; export ${fn('k', 'y * 100.')} export class D extends C { w: f32 = K; n(): f32 { return k(this.w) + this.m(); } } ${f('const d = new D(); return d.v + d.w + d.n() * x;')} }\n${callsF}`,
      50111,
    ],
    'in the type and the construction of a value': [
      `class C { v: f32 = 1.; m(): f32 { return this.v; } }\nnamespace A { export class C { v: f32 = 100.; m(): f32 { return this.v * 2.; } } function q(c: C): f32 { return c.m(); } ${f('return x * q(new C());')} }\n${callsF}`,
      1000,
    ],
    'in a method of an object literal': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} ${f('const o = { v: x, m(): f32 { return k(this.v); } }; return o.m();')} }\n${callsF}`,
      500,
    ],
  });
});

const point = 'class P { v: f32 = 1.; }';
const gives = (name = 'mk'): string => `function ${name}(p: P): P { return p; }`;
const builds = (name = 'mk'): string => `function ${name}(p: P): P { return new P(); }`;
const twoNames = f('const a = new P(); const b = mk(a); b.v = x; return a.v * 100. + b.v;');

describe('an object that a function of a namespace gives back keeps its identity (issue #2493, OD-5)', () => {
  cases({
    'where the function of the file gives back its parameter': [
      `${point}\n${gives()}\nnamespace A { ${builds()} ${twoNames} }\n${callsF}`,
      105,
    ],
    'where the function of the file builds a new object': [
      `${point}\n${builds()}\nnamespace A { ${gives()} ${twoNames} }\n${callsF}`,
      505,
    ],
    'where the file declares no function of the name': [
      `${point}\nnamespace A { ${gives()} ${twoNames} }\n${callsF}`,
      505,
    ],
    'where another block exports the function': [
      `${point}\nnamespace A { export ${gives()} }\nnamespace A { ${twoNames} }\n${callsF}`,
      505,
    ],
    'where the function writes it': [
      `${point}\nfunction w(p: P): f32 { return p.v; }\nnamespace A { function w(p: P): f32 { p.v = 9.; return 1.; } ${f('const a = new P(); const r = w(a); return a.v * 10. + r;')} }\n${callsF}`,
      91,
    ],
    'where a nested namespace hides a static function of the file': [
      `class Q { n: f32 = 1.; }\nclass C { n: f32 = 1.; static mk(c: C): C { return new C(); } }\nnamespace A { export namespace C { export function mk(q: Q): Q { return q; } } ${f('const q = new Q(); const d = C.mk(q); d.n = x; return q.n * 10. + d.n;')} }\n${callsF}`,
      55,
    ],
    'where a class of the namespace hides an alias of the file': [
      `type V = f32;\nnamespace A { export class V { v: f32 = 1.; } function mk(v: V): V { return v; } ${f('const a = new V(); const b = mk(a); b.v = x; return a.v * 8. + b.v;')} }\n${callsF}`,
      45,
    ],
  });

  it('is refused where a class of the namespace holds the object that the class of the file does not', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade"\n${point}\nclass W { p: f32 = 1.; }\nnamespace A { export class W { p: P = new P(); } ${f('const a = new W(); const b: W = { ...a }; b.p.v = x; return a.p.v * 10. + b.p.v;')} }\n${callsF}\n`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('TS8099: "a" is stored in a second place here');
    expect(editor).toEqual([...compiler]);
  });

  it('is refused where a function inside the body hides the one of the file', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade"\n${point}\n${builds()}\nexport function h(x: f32): f32 { ${gives()} const a = new P(); const b = mk(a); b.v = x; return a.v * 10. + b.v; }\n`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('TS8099: "b" would name an object that "mk(a)" gives back');
    expect(editor).toEqual([...compiler]);
  });
});

describe('a generic function whose emitted name another function has (issue #2493, Rule 3.2)', () => {
  const generic = 'function id<T>(t: T): T { return t; }';
  for (const [title, body] of [
    [
      'before the function',
      `namespace A { export ${generic} }\n${fn('A_id', 'y * 2.')}\nexport function h(x: f32): f32 { return A.id(x) * 10. + A_id(x); }`,
    ],
    [
      'after the function',
      `${fn('A_id', 'y * 2.')}\nnamespace A { export ${generic} }\nexport function h(x: f32): f32 { return A.id(x) * 10. + A_id(x); }`,
    ],
  ] as const) {
    it(`is read ${title}`, () => {
      const source = `"use typeshade"\n${body}\n`;
      expect(typescriptValue(source, [5])).toBe(60);
      takes(source, 60);
    });
  }
});

describe('a mixin of a namespace (issue #2493, Rule 3.2)', () => {
  const mixin = (value: string): string =>
    `function M<T extends AnyClass>(B: T) { return class extends B { w: f32 = ${value}; } }`;
  cases({
    'hides the one of the file': [
      `${point}\n${mixin('5.')}\nnamespace A { ${mixin('25.')} export class D extends M(P) {} ${f('return new D().w;')} }\n${callsF}`,
      25,
    ],
    'extends the class of the namespace': [
      `${point}\n${mixin('5.')}\nnamespace A { export class P { v: f32 = 9.; } export class D extends M(P) {} ${f('return new D().w * new D().v;')} }\n${callsF}`,
      45,
    ],
  });
});

describe('the reading of a number follows the declaration (issue #2493, Rule 3.2)', () => {
  cases({
    'of a constant next to bits of the file': [
      `const k = 0xffffffff;\nnamespace A { const k = 7; ${f('return f32(k) / 2.;')} }\n${callsF}`,
      3.5,
    ],
    'of a constant next to a shift of the file': [
      `const k = 1 << 3;\nnamespace A { const k = 7; ${f('return f32(k / 2);')} }\n${callsF}`,
      3.5,
    ],
    'of a function next to a shift of the file': [
      `const k = 1 << 3;\nnamespace A { function k(): i32 { return 7; } ${f('return f32(k());')} }\n${callsF}`,
      7,
    ],
  });

  it('and refuses the division of bits that a function of the namespace gives', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade"\nnamespace A { function k() { return 5 & 3; } ${f('return f32(k() / 2);')} }\n${callsF}\n`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('TS8003: "k()" is an integer by its bit operator');
    expect(editor).toEqual([...compiler]);
  });
});

describe('a static member of a class of a namespace (issue #2493, Rule 3.2)', () => {
  cases({
    'is read by the short name of the class': [
      `namespace A { export class C { static t: f32 = 2.; m(): f32 { return C.t; } } ${f('return x * C.t + new C().m();')} }\n${callsF}`,
      12,
    ],
    'is read by the short name when it is private': [
      `namespace A { export class C { static #t: f32 = 2.; m(): f32 { return C.#t; } } ${f('return x * new C().m();')} }\n${callsF}`,
      10,
    ],
    'is the constant of the namespace merged with the class': [
      `namespace A { export class C { v: f32 = 2.; m(): f32 { return C.S * this.v; } } export namespace C { export const S: f32 = 3.; } ${f('return new C().m() * x;')} }\n${callsF}`,
      30,
    ],
    'starts from the constant of the namespace': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 100.; export class C { static t: f32 = K; } ${f('return C.t;')} }\n${callsF}`,
      100,
    ],
    'starts from the constant of the namespace when a function writes it': [
      `const K: f32 = 1.;\nnamespace A { const K: f32 = 100.; export class C { static t: f32 = K; } ${f('C.t = C.t + 1.; return C.t;')} }\n${callsF}`,
      101,
    ],
  });

  it('is never the static function of the class of the file', () => {
    bothRefuse(
      `"use typeshade"\nclass C { static m(y: f32): f32 { return y + 1.; } }\nnamespace A { export class C { static m(y: f32): f32 { return y * 100.; } } ${f('return C.m(x);')} }\n${callsF}\n`,
      'TS8022',
      '"C" is a class inside a namespace, and a shader does not read the static members of one ' +
        '("C.m"). Declare "C" at the top level of the file and use "C.m".',
    );
  });
});

describe('a function named as a value is the nearest declaration (issue #2493, Rule 3.2)', () => {
  cases({
    'held in a variable': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} ${f('const g: (y: f32) => f32 = k; return g(x);')} }\n${callsF}`,
      500,
    ],
    'chosen at run time': [
      `${fn('k', 'y + 1.')}\n${fn('j', 'y + 2.')}\nnamespace A { ${fn('k', 'y * 100.')} ${fn('j', 'y * 10.')} ${f('const g: (y: f32) => f32 = x > 3. ? k : j; return g(x);')} }\n${callsF}`,
      500,
    ],
    'held next to a generic function of the namespace': [
      `${fn('k', 'y + 1.')}\nnamespace A { function k<T>(y: T): T { return y; } ${f('const g: (y: f32) => f32 = k; return g(x);')} }\n${callsF}`,
      5,
    ],
    'held next to a static function whose emitted name it has': [
      `class C { static m(y: f32): f32 { return y + 1.; } }\nnamespace A { ${fn('C_m', 'y * 100.')} ${f('const g: (y: f32) => f32 = x > 3. ? C.m : C_m; return g(x) + C_m(x);')} }\n${callsF}`,
      506,
    ],
    'handed to a function': [
      `${fn('k', 'y + 1.')}\nfunction ap(g: (y: f32) => f32, x: f32): f32 { return g(x); }\nnamespace A { ${fn('k', 'y * 100.')} ${f('return ap(k, x);')} }\n${callsF}`,
      500,
    ],
    'handed to an array method': [
      `${fn('k', 'y + 1.')}\nnamespace A { ${fn('k', 'y * 100.')} ${f('const a: array<f32, 2> = [x, 2.]; const b = a.map(k); return b[0] + b[1];')} }\n${callsF}`,
      700,
    ],
    'called in an arrow function': [
      `${fn('k', 'y + 1.')}\nconst K: f32 = 1.;\nnamespace A { const K: f32 = 3.; ${fn('k', 'y * 100.')} ${f('const g = (y: f32): f32 => k(y) * K; return g(x);')} }\n${callsF}`,
      1500,
    ],
  });
});

describe('a name of an imported file is its own declaration (issue #2493, Rule 3.2)', () => {
  const importCases: Record<string, readonly [string, string, number]> = {
    'a namespace hides an imported function of its name': [
      `export ${fn('k', 'y + 1.')}`,
      `import { k } from './b.shade';\nnamespace A { ${fn('k', 'y * 100.')} ${f('return k(x);')} }\nexport function h(x: f32): f32 { return A.f(x) + k(x); }`,
      506,
    ],
    'an alias reaches the imported function past a namespace member of its first name': [
      `export ${fn('k', 'y + 1.')}`,
      `import { k as q } from './b.shade';\nnamespace A { export ${fn('k', 'y * 100.')} ${f('return q(x);')} }\nexport function h(x: f32): f32 { return A.f(x) + A.k(x); }`,
      506,
    ],
    'an alias reaches the imported class past a namespace class of its first name': [
      'export class C { v: f32 = 1.; }',
      `import { C as Q } from './b.shade';\nnamespace A { export class C { v: f32 = 100.; } ${f('const q: Q = new Q(); return x * q.v;')} }\nexport function h(x: f32): f32 { const c = new A.C(); return A.f(x) + c.v; }`,
      105,
    ],
    'an alias reaches the imported namespace past a nested one of its first name': [
      `export namespace N { export ${fn('k', 'y + 1.')} }`,
      `import { N as M } from './b.shade';\nnamespace A { export namespace N { export ${fn('k', 'y * 100.')} } ${f('return M.k(x) + N.k(x);')} }\n${callsF}`,
      506,
    ],
    'an exported function of an imported namespace has the name of a function of the entry': [
      `export namespace A { export ${fn('k', 'y * 100.')} ${f('return k(x);')} }`,
      `import { A } from './b.shade';\n${fn('k', 'y')}\nexport function h(x: f32): f32 { return A.f(x) + A.k(x) + k(x); }`,
      1005,
    ],
    'an exported namespace of an imported namespace has the name of a function of the entry': [
      `export namespace A { export namespace N { export ${fn('k', 'y * 100.')} } ${f('return N.k(x);')} }`,
      `import { A } from './b.shade';\n${fn('N', 'y')}\nexport function h(x: f32): f32 { return A.f(x) + A.N.k(x) + N(x); }`,
      1005,
    ],
    'an exported class of an imported namespace has the name of a class of the entry': [
      `export namespace A { export class C { v: f32 = 100.; } ${f('return new C().v * x;')} }`,
      `import { A } from './b.shade';\nclass C { v: f32 = 1.; }\nexport function h(x: f32): f32 { const c: A.C = new A.C(); return A.f(x) + c.v + new C().v; }`,
      601,
    ],
    'an imported namespace keeps its own names next to those of the entry': [
      `export ${fn('k', 'y + 7.')}\nexport namespace A { ${fn('k', 'y * 100.')} ${f('return k(x);')} }`,
      `import { A } from './b.shade';\n${fn('k', 'y + 1.')}\nexport function h(x: f32): f32 { return A.f(x) + k(x); }`,
      506,
    ],
  };
  for (const [title, [library, entry, want]] of Object.entries(importCases)) {
    it(title, () =>
      takes(`"use typeshade"\n${entry}\n`, want, (path) =>
        path.endsWith('b.shade.ts') ? `"use typeshade"\n${library}\n` : undefined,
      ),
    );
  }
});
