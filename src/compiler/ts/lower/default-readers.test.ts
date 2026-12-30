import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { glslEs300Backend } from '../../../core/backends/glsl.js';
import { emitModule, wgslBackend } from '../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../core/emit.js';
import type { ModuleDecl } from '../../../core/ir/index.js';
import { compileModule } from '../../../core/oracle.js';
import { withSharedApi } from '../program/session.js';

const ARGS: readonly (readonly [number, number])[] = [
  [3, -1.5],
  [1, 2],
];

function typescriptValues(source: string): number[] {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (x: number, y: number) => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return ARGS.map((a) => Math.fround(exports['t']!(...a)));
}

const oracleValues = (m: ModuleDecl): unknown[] => {
  const cpu = compileModule(m, { precision: 'f32' });
  return ARGS.map((a) => cpu.fns['t']!(...a));
};

const CASES: readonly (readonly [string, string])[] = [
  [
    'a function parameter',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { return d(1) + B * 10; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a module constant',
    `"use typeshade";
const K: f32 = 7;
function d(i: f32, v: f32 = K): f32 { return v + i; }
function g(K: f32): f32 { return d(1) + K * 10; }
export function t(x: f32, y: f32): f32 { return g(x); }`,
  ],
  [
    'an arrow function parameter, around a method and a static method',
    `"use typeshade";
let B: f32 = 5;
class C { s: f32 = 1; m(v: f32 = B): f32 { return this.s + v; } static q(v: f32 = B): f32 { return v; } }
export function t(x: f32, y: f32): f32 { B = 5; const c = new C(); const f = (B: f32): f32 => c.m() + C.q() * 10 + B * 100; return f(x); }`,
  ],
  [
    'a parameter around a constructor call',
    `"use typeshade";
let B: f32 = 5;
class C { s: f32; constructor(v: f32 = B) { this.s = v; } }
function g(B: f32): f32 { const c = new C(); return c.s + B * 10; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a parameter of a local function',
    `"use typeshade";
let B: f32 = 5;
export function t(x: f32, y: f32): f32 { B = 5; const d = (i: f32, v: f32 = B): f32 => v + i; const g = (B: f32): f32 => d(1) + B * 10; return g(x); }`,
  ],
  [
    'a parameter that the function writes',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { B = B + 1; return d(1) + B * 10; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a parameter that a nested local function captures',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
export function t(x: f32, y: f32): f32 { B = 5; const run = (B: f32): f32 => { const h = (): f32 => B * 100; const g = (): f32 => d(1) + h(); return g(); }; return run(x); }`,
  ],
  [
    'a default read after an argument that writes the variable',
    `"use typeshade";
let B: f32 = 5;
function w(): f32 { B = B + 1; return 2; }
function d(i: f32, v: f32 = B): f32 { return v + i * 10; }
function g(B: f32): f32 { return d(w()) + B * 100; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x) + g(y); }`,
  ],
  [
    'a default that calls a function with such a default',
    `"use typeshade";
let B: f32 = 5;
function e(u: f32 = B): f32 { return u * 2; }
function d(i: f32, v: f32 = e()): f32 { return v + i; }
function g(B: f32): f32 { return d(1) + B * 10; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a parameter of a function argument',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function ap(f: (a: f32) => f32, B: f32): f32 { return f(B) + d(2) * 100; }
export function t(x: f32, y: f32): f32 { B = 5; return ap((B) => d(1) + B * 10, x); }`,
  ],
  [
    'a file function that has the name of the reader',
    `"use typeshade";
let B: f32 = 5;
function d_default_v(): f32 { return 1; }
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { return d(1) + B * 10 + d_default_v() * 1000; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'two defaults and two parameters',
    `"use typeshade";
let B: f32 = 5;
let C: f32 = 6;
function d(i: f32, v: f32 = B, w: f32 = B + C): f32 { return v + i * w; }
function g(B: f32, C: f32): f32 { return d(1) + B * 10 + d(2) + C + d(1, 2); }
export function t(x: f32, y: f32): f32 { B = 5; C = 6; return g(x, y); }`,
  ],
  [
    'no parameter of the name',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
export function t(x: f32, y: f32): f32 { B = 5; return d(x); }`,
  ],
  [
    'an optional parameter that takes the default',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B?: f32): f32 { return d(1, B); }
export function t(x: f32, y: f32): f32 { B = 5; return g() + g(x) * 10; }`,
  ],
  [
    'a written undefined that takes the default',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B, w: f32 = 2): f32 { return v * w + i; }
function g(B: f32): f32 { return d(1, undefined) + d(2, undefined, B) * 10 + B * 100; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a choice of undefined that takes the default',
    `"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { return d(1, B > 2 ? undefined : B) + B * 10; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'an optional result of a call that takes the default',
    `"use typeshade";
let B: f32 = 5;
function o(a: f32): f32 | undefined { if (a > 2) { return undefined; } return a; }
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { return d(1, o(B)) + B * 10; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a default read before a call that writes the variable',
    `"use typeshade";
let B: f32 = 5;
function w(): f32 { B = B + 1; return 2; }
function d(v: f32 = B): f32 { return v; }
function g(B: f32): f32 { return d() + w() * 100 + d() * 1000 + B; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'defaults around an argument that writes the variable',
    `"use typeshade";
let B: f32 = 5;
function w(): f32 { B = B + 1; return 2; }
function d(u: f32, v: f32 = B): f32 { return u + v; }
function g(B: f32): f32 { return d(1) * 1000 + d(w()) + d(1) * 10 + B; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a module variable that has the name of the reader',
    `"use typeshade";
let B: f32 = 5;
let d_default_v: f32 = 4;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { return d(1) + B * 10 + d_default_v; }
export function t(x: f32, y: f32): f32 { B = 5; d_default_v = 4; return g(x); }`,
  ],
  [
    'a module constant that has the name of the reader',
    `"use typeshade";
let B: f32 = 5;
const d_default_v: f32 = 4;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { return d(1) + B * 10 + d_default_v; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a class that has the name of the reader',
    `"use typeshade";
let B: f32 = 5;
class d_default_v { s: f32 = 4; }
function d(i: f32, v: f32 = B): f32 { return v + i; }
function g(B: f32): f32 { const c = new d_default_v(); return d(1) + B * 10 + c.s; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`,
  ],
  [
    'a default object of the module that the function writes',
    `"use typeshade";
let A: array<f32, 2> = [1, 2];
function d(v: array<f32, 2> = A): f32 { v[0] += 1; return v[0]; }
function g(A: f32): f32 { return d() + d() * 10 + A * 100; }
export function t(x: f32, y: f32): f32 { A = [5, 2]; return g(x) + A[0] * 1000; }`,
  ],
  [
    'a default array that holds the hidden name and that the function writes',
    `"use typeshade";
let A: f32 = 1;
function d(v: array<f32, 2> = [A, 2]): f32 { v[0] += 1; return v[0]; }
function g(A: f32): f32 { return d() + d() * 10 + A * 100; }
export function t(x: f32, y: f32): f32 { A = 5; return g(x) + A * 1000; }`,
  ],
];

describe('a default value reads the module variable that a parameter of the caller hides (issue 2586)', () => {
  for (const [label, source] of CASES) {
    it(`gives the TypeScript value on the oracle and at every level: ${label}`, () => {
      const { result } = bothTake(source);
      const expected = typescriptValues(source);
      expect(oracleValues(result.module)).toEqual(expected);
      for (const backend of [wgslBackend, glslEs300Backend])
        for (const level of ['O0', 'O1', 'O2'] as const) {
          const { lowered } = emitModuleLowered(result.module, backend, undefined, level);
          expect(oracleValues(lowered)).toEqual(expected);
        }
    });
  }

  it('reads a storage binding that a parameter hides', () => {
    const { result } = bothTake(`"use typeshade";
declare const B: storage<array<f32, 4>, "read">;
function d(i: f32, v: f32 = B[1]): f32 { return v + i; }
function g(B: array<f32, 4>): f32 { return d(1) + B[1] * 10; }
export function t(x: f32, y: f32): f32 { return g([x, y, 3, 4]); }
`);
    const cpu = compileModule(result.module, { precision: 'f32' });
    cpu.setBinding('B', [1.5, -2, 3, 8]);
    expect(cpu.fns['t']!(3, -1.5)).toBe(-16);
  });

  it('refuses a hidden default that the function writes, where the host names the parameter', () => {
    bothRefuse(
      `"use typeshade";
let A: f32 = 1;
function d(v: array<f32, 2> = [A, 2]): f32 { v[0] += 1; return v[0]; }
export function k(o: array<f32>, A: f32): void { o[0] = d() + A; }`,
      'TS8099',
      '"d" writes the object that "v" takes by default, and that default reads a name that a ' +
        'parameter of this function hides: not supported yet (change 0142). Rename the parameter ' +
        'of this function.',
    );
  });

  it('writes the default in place where nothing hides the name', () => {
    const { result } = bothTake(`"use typeshade";
let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
export function t(x: f32): f32 { B = 5; return d(x); }
`);
    expect(result.module.funcs.map((f) => f.name)).toEqual(['d', 't']);
    expect(emitModule(result.module)).not.toContain('d_default_v');
  });

  it('names the function that reads a hidden default for the parameter as written', () => {
    const { result } = bothTake(`"use typeshade";
let A: f32 = 1;
let B: f32 = 5;
function d(A: f32 = B): f32 { return A; }
export function k(o: array<f32>, B: f32): void { o[0] = d() + B + A; }`);
    expect(result.module.funcs.map((f) => f.name)).toContain('d_default_A');
  });
});
