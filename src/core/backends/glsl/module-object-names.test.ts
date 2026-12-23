import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { MODULE_OBJECT_NAME_SOURCES } from '../../../../scripts/compile-gate-module-object-names.js';
import { bothTake } from '../../../testing/both-halves.js';
import type { EmitPlugin } from '../../emit.js';
import type { ModuleDecl } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { emitGlslModule } from '../glsl.js';
import { withSharedApi } from '../../../compiler/ts/program/session.js';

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
  return ARGS.map((a) => (cpu.fns['fs']!([...a]) as number[])[0]);
};

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y), 0., 0., 1.); }';

const CASES: readonly (readonly [string, string])[] = [
  [
    'a module object, and a parameter that is written',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function g(A: P): f32 { return bump(A); }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; return g(q) + A.a * 100 + q.a * 1000; }
`,
  ],
  [
    'a parameter that is read',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function g(A: P, v: f32): f32 { return rd(A, v); }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; return g(q, 2) + A.a * 1000; }
`,
  ],
  [
    'a parameter that gets a new object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function g(A: P): f32 { A = new P(); A.a = 7; return bump(A) + rd(A, 1); }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = 50; const q = new P(); q.a = x; return g(q) + A.a * 100 + q.a * 10000; }
`,
  ],
  [
    'a local in an inner block',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function g(v: f32): f32 { let s = A.a; if (v > 0) { const A = new P(); A.a = v; s += bump(A) * 10 + rd(A, 2); } return s + A.a * 1000; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = 5; return g(x) + g(y); }
`,
  ],
  [
    'a local in a loop',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function g(v: f32): f32 { let s = 0.0; for (let i = 0; i < 3; i++) { const A = new P(); A.a = v + f32(i); s += bump(A); } return s + A.a * 100; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = 5; return g(x); }
`,
  ],
  [
    'a nested call',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function h(q: P): f32 { return bump(q) + rd(q, 1); }
function g(A: P, v: f32): f32 { return h(A) * v + bump(A); }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; return g(q, 2) + A.a * 100 + h(A) * 7 + A.a * 1000; }
`,
  ],
  [
    'the receiver of a method',
    `"use typeshade";
class P { a: f32 = 1; up(v: f32): f32 { this.a = this.a + v; return this.a; } }
let A: P;
function g(A: P): f32 { return A.up(2) + A.up(3) * 10; }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; return g(q) + A.a * 1000; }
`,
  ],
  [
    'a field of the parameter',
    `"use typeshade";
class I { v: f32 = 1; }
class O { i: I = new I(); }
function bi(i: I): f32 { i.v = i.v + 1; return i.v; }
let A: O;
function g(A: O): f32 { return bi(A.i); }
export function t(x: f32, y: f32): f32 { A = new O(); const q = new O(); q.i.v = x; return g(q) + A.i.v * 100; }
`,
  ],
  [
    'a module array',
    `"use typeshade";
function put(b: array<f32, 4>): f32 { b[1] = b[1] + 2; return b[1]; }
function sum(b: array<f32, 4>, v: f32): f32 { let s = v; for (let i = 0; i < 4; i++) { s = s * 2 + b[i]; if (s > 1000) { return s; } } return s; }
let B: array<f32, 4> = [1, 2, 3, 4];
function g(B: array<f32, 4>): f32 { return put(B) + sum(B, 1); }
export function t(x: f32, y: f32): f32 { B = [1, 2, 3, 4]; let q: array<f32, 4> = [x, y, 1, 1]; return g(q) + B[1] * 1000; }
`,
  ],
  [
    'a module constant',
    `"use typeshade";
function put(b: array<f32, 4>): f32 { b[1] = b[1] + 2; return b[1]; }
function sum(b: array<f32, 4>, v: f32): f32 { let s = v; for (let i = 0; i < 4; i++) { s = s * 2 + b[i]; if (s > 1000) { return s; } } return s; }
const K: array<f32, 4> = [1, 2, 3, 4];
function g(K: array<f32, 4>): f32 { return put(K) + sum(K, 1); }
export function t(x: f32, y: f32): f32 { let q: array<f32, 4> = [x, y, 1, 1]; return g(q) + sum(K, 0) * 100; }
`,
  ],
  [
    'a uniform',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
interface U { a: f32; b: f32; }
declare const A: uniform<U>;
function bu(p: U): f32 { p.a = p.a + 1; return p.a; }
function g(A: U): f32 { return bu(A) + bu(A) * 10; }
export function t(x: f32, y: f32): f32 { const q: U = { a: x, b: y }; return g(q) + q.a * 100; }
`,
  ],
  [
    'a storage binding',
    `"use typeshade";
function put(b: array<f32, 4>): f32 { b[1] = b[1] + 2; return b[1]; }
function sum(b: array<f32, 4>, v: f32): f32 { let s = v; for (let i = 0; i < 4; i++) { s = s * 2 + b[i]; if (s > 1000) { return s; } } return s; }
declare const B: storage<array<f32, 4>, "read">;
function g(B: array<f32, 4>): f32 { return put(B) + sum(B, 1) + B[1]; }
export function t(x: f32, y: f32): f32 { let q: array<f32, 4> = [x, y, 1, 1]; return g(q) + q[1] * 100; }
`,
  ],
  [
    'a texture',
    `"use typeshade";
function put(b: array<f32, 4>): f32 { b[1] = b[1] + 2; return b[1]; }
function sum(b: array<f32, 4>, v: f32): f32 { let s = v; for (let i = 0; i < 4; i++) { s = s * 2 + b[i]; if (s > 1000) { return s; } } return s; }
declare const B: texture_2d<f32>;
function g(B: array<f32, 4>): f32 { return put(B) + sum(B, 1); }
export function t(x: f32, y: f32): f32 { let q: array<f32, 4> = [x, y, 1, 1]; return g(q) + q[1] * 100; }
`,
  ],
  [
    'an override',
    `"use typeshade";
function put(b: array<f32, 4>): f32 { b[1] = b[1] + 2; return b[1]; }
function sum(b: array<f32, 4>, v: f32): f32 { let s = v; for (let i = 0; i < 4; i++) { s = s * 2 + b[i]; if (s > 1000) { return s; } } return s; }
declare const B: override<f32>;
function g(B: array<f32, 4>): f32 { return put(B) + sum(B, 1); }
export function t(x: f32, y: f32): f32 { let q: array<f32, 4> = [x, y, 1, 1]; return g(q) + q[1] * 100; }
`,
  ],
  [
    'a call that writes the module object too',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function rd(p: P, v: f32): f32 { let s = p.a * v; for (let i = 0; i < 40; i++) { if (s > 90) { return s; } s = s * 1.5 + p.b; } return s; }
let A: P;
function w(): f32 { A.a = A.a + 10; return A.a; }
function g(A: P): f32 { return bump(A) + w() * 10 + A.a; }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; const r = g(q); return r + A.a * 1000 + bump(A); }
`,
  ],
];

describe('a parameter or a local that has the name of a module object on GLSL ES 3.00 (issue 2628)', () => {
  for (const [label, source] of CASES)
    it(`keeps the TypeScript value in the default emit: ${label}`, () => {
      const { result } = bothTake(`${source}${ENTRY}\n`);
      const expected = typescriptValues(source);
      expect(oracleValues(result.module)).toEqual(expected);
      let glsl: ModuleDecl | undefined;
      const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (glsl = m) };
      emitGlslModule(result.module, 'fragment', { plugins: [capture] });
      expect(oracleValues(glsl!)).toEqual(expected);
    });

  it('frees the name of an override, which GLSL writes as a macro', () => {
    const { result } = bothTake(MODULE_OBJECT_NAME_SOURCES[0]!.source);
    const code = emitGlslModule(result.module, 'fragment');
    expect(code).toContain('#define K 7.0');
    expect(code).toContain('float h(float K_, int n)');
  });

  it('leaves the names of a module whose parameters hide nothing', () => {
    const { result } = bothTake(`"use typeshade";
class P { a: f32 = 1; }
let A: P;
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
${ENTRY.replace('t(uv.x, uv.y)', 'run(uv.x)')}
function run(x: f32): f32 { A = new P(); const q = new P(); q.a = x; return bump(q) + bump(A); }
`);
    const code = emitGlslModule(result.module, 'fragment');
    expect(code).toContain('float bump_A(');
    expect(code).not.toMatch(/\bA_\b/);
  });
});
