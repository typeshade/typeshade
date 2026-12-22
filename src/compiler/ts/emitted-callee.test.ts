// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../testing/both-halves.js';
import { withSharedApi } from './program/session.js';

function typescriptValue(source: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (...a: number[]) => number> = {};
  new Function('exports', 'f32', 'i32', 'u32', js)(
    exports,
    Math.fround,
    (v: number) => v | 0,
    (v: number) => v >>> 0,
  );
  return exports['h']!(...args);
}

function agrees(body: string, args: readonly number[] = [5]): void {
  const source = `"use typeshade"\n${body}\n`;
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  expect(halves.result.eval('h', [...args])).toBe(typescriptValue(source, args));
}

const local = (name: string): string => `function ${name}(y: f32): f32 { return y * 7.; }`;
const localArrow = (name: string): string => `const ${name} = (y: f32): f32 => y * 7.;`;

describe('a local function named like an emitted name leaves the namespace call alone (issue #2480, Rule 8.17)', () => {
  const N = 'namespace N { export function k(y: f32): f32 { return y + 1.; } }';

  it('calls the namespace function from a block that declares N_k', () => {
    agrees(`${N}\nexport function h(x: f32): f32 { { ${local('N_k')} return N.k(x); } }`);
  });

  it('calls the namespace function and the body-level function declaration N_k', () => {
    agrees(
      `${N}\nexport function h(x: f32): f32 { ${local('N_k')} return N.k(x) * 10. + N_k(x); }`,
    );
  });

  it('calls the namespace function and the body-level const arrow N_k', () => {
    agrees(
      `${N}\nexport function h(x: f32): f32 { ${localArrow('N_k')} return N.k(x) * 10. + N_k(x); }`,
    );
  });

  it('calls the function of a nested namespace next to a local A_B_k', () => {
    agrees(
      'namespace A { export namespace B { export function k(y: f32): f32 { return y + 1.; } } }\n' +
        `export function h(x: f32): f32 { ${local('A_B_k')} return A.B.k(x) * 10. + A_B_k(x); }`,
    );
  });

  it('calls a namespace generic function next to a local N_k of another arity', () => {
    agrees(
      'namespace N { export function k<T>(y: T): T { return y; } }\n' +
        'export function h(x: f32): f32 { function N_k(y: f32, z: f32): f32 { return y * 7.; } ' +
        'return N.k(x) * 10. + N_k(x, x); }',
    );
  });
});

describe('a local function named like a class emitted name leaves the class member alone (issue #2480, Rule 8.17)', () => {
  const C =
    'class C { a: f32 = 1.; constructor(a: f32) { this.a = a; } ' +
    'm(y: f32): f32 { return y + this.a; } get g(): f32 { return this.a + 1.; } ' +
    'static s(y: f32): f32 { return y + 1.; } static get t(): f32 { return 3.; } }';

  it('calls the static function next to a local C_s', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${local('C_s')} return C.s(x) * 10. + C_s(x); }`,
    );
  });

  it('holds the static function as a value next to a local C_s', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${local('C_s')} const f = C.s; return f(x) * 10. + C_s(x); }`,
    );
  });

  it('calls the method next to a local C_m', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${local('C_m')} const c = new C(1.); return c.m(x) * 10. + C_m(x); }`,
    );
  });

  it('calls the method inside an arrow next to a local C_m', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${localArrow('C_m')} const c = new C(1.); ` +
        'const f = (y: f32): f32 => c.m(y); return f(x) * 10. + C_m(x); }',
    );
  });

  it('constructs the class next to a local C_new', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${local('C_new')} const c = new C(x); return c.a * 10. + C_new(x); }`,
    );
  });

  it('reads the getter next to a local C_get_g', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${local('C_get_g')} const c = new C(x); return c.g * 10. + C_get_g(x); }`,
    );
  });

  it('reads the static getter next to a local C_get_t', () => {
    agrees(
      `${C}\nexport function h(x: f32): f32 { ${local('C_get_t')} return C.t * 10. + C_get_t(x); }`,
    );
  });

  it('constructs a class of a namespace and reads its members next to local M_C_new, M_C_m and M_C_get_g', () => {
    agrees(
      'namespace M { export class C { a: f32 = 1.; constructor(a: f32) { this.a = a; } ' +
        'get g(): f32 { return this.a + 1.; } m(y: f32): f32 { return y + this.a; } } }\n' +
        `export function h(x: f32): f32 { ${local('M_C_new')} ${local('M_C_m')} ${local('M_C_get_g')} ` +
        'const c = new M.C(x); return (c.a + c.g + c.m(x)) * 100. + M_C_new(x) + M_C_m(x) + M_C_get_g(x); }',
    );
  });

  it('calls super members next to local B_m, B_get_g and B_new', () => {
    agrees(
      'class B { a: f32 = 0.; constructor(a: f32) { this.a = a; } m(y: f32): f32 { return y + 1.; } ' +
        'get g(): f32 { return this.a + 1.; } }\n' +
        'class D extends B { constructor(a: f32) { super(a + 1.); } ' +
        `m(y: f32): f32 { ${local('B_m')} return super.m(y) * 10. + B_m(y); } ` +
        `get g(): f32 { ${local('B_get_g')} return super.g * 10. + B_get_g(this.a); } }\n` +
        `export function h(x: f32): f32 { ${local('B_new')} const d = new D(x); return d.m(x) + d.g + d.a + B_new(x); }`,
    );
  });
});

describe('a local function named like the base constructor leaves super(...) alone (issue #2480, Rule 8.17)', () => {
  const B = 'class B { a: f32 = 0.; constructor(a: f32) { this.a = a; } }';

  it('passes a local B_new function value to super(...)', () => {
    agrees(
      `${B}\nclass D extends B { constructor(a: f32) { ${local('B_new')} super(B_new(a)); } }\n` +
        'export function h(x: f32): f32 { const d = new D(x); return d.a; }',
    );
  });

  it('calls super(...) next to a local const arrow B_new', () => {
    agrees(
      `${B}\nclass D extends B { b: f32 = 0.; constructor(a: f32) { ${localArrow('B_new')} ` +
        'super(a); this.b = B_new(a); } }\n' +
        'export function h(x: f32): f32 { const d = new D(x); return d.a * 10. + d.b; }',
    );
  });
});
