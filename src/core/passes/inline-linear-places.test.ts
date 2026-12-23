import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { emitModule, wgslBackend } from '../backends/wgsl.js';
import { emitModuleLowered, type EmitPlugin } from '../emit.js';
import type { ModuleDecl } from '../ir/index.js';
import { compileModule } from '../oracle.js';
import { inline } from '../../emit-prod.js';
import { withSharedApi } from '../../compiler/ts/program/session.js';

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
    'a class instance that the helper only reads',
    `"use typeshade";
class Acc { s: f32 = 2; n: f32 = 0; }
function f(a: Acc, v: f32): f32 { let k = a.s * v; k = k + 1.0; return k; }
export function t(x: f32, y: f32): f32 { const a = new Acc(); a.s = x; const r = f(a, y); a.s = y + 1; return r + f(a, x) * 10; }`,
  ],
  [
    'a fixed-size array read in a loop',
    `"use typeshade";
function sum(xs: array<f32, 4>, k: f32): f32 { let s = 0.0; for (let i = 0; i < 4; i++) { s = s + xs[i] * k; } return s; }
export function t(x: f32, y: f32): f32 { let xs: array<f32, 4> = [x, y, 3, 4]; const r = sum(xs, 2); xs[1] = x + 1; return r * 100 + sum(xs, y); }`,
  ],
  [
    'a field handed on to a second reader',
    `"use typeshade";
class In { v: f32 = 1; w: f32 = 3; }
class Out { i: In = new In(); w: f32 = 0; }
function g(i: In, x: f32): f32 { let q = i.v * x; q = q + i.w; return q; }
function f(o: Out, x: f32): f32 { let k = g(o.i, x); k = k + o.w; return k * 2; }
export function t(x: f32, y: f32): f32 { const o = new Out(); o.w = x; o.i.v = y; const r = f(o, x); o.i.w = 7; return r + f(o, y) * 100; }`,
  ],
  [
    'an instance that a kept helper reads too',
    `"use typeshade";
class Acc { s: f32 = 2; n: f32 = 0; }
function mk(x: f32): Acc { const a = new Acc(); a.s = x; return a; }
function early(a: Acc, v: f32): f32 { if (a.s > v) { return a.n + 1; } let q = a.s * 3; for (let i = 0; i < 40; i++) { if (q > 900) { return q; } q = q * 1.5 + a.s; } return q; }
function f(a: Acc, v: f32): f32 { let k = a.s * v; k = k + 1.0; return k; }
export function t(x: f32, y: f32): f32 { const a = mk(x); const b = mk(y + 9); return early(a, 5) + f(b, y) + early(b, 1) + f(a, x); }`,
  ],
  [
    'write then read in one expression',
    `"use typeshade";
class Acc { s: f32 = 2; n: f32 = 0; }
function bump(a: Acc): f32 { a.s = a.s + 1; return a.s; }
function f(a: Acc, v: f32): f32 { let k = a.s * v; k = k + 1.0; return k; }
export function t(x: f32, y: f32): f32 { const a = new Acc(); a.s = x; return f(a, y) + bump(a) * 10 + f(a, x) * 100; }`,
  ],
  [
    'an element at a computed index, beside a local named like the index temporary',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function f(p: P, v: f32): f32 { let a0x0 = p.a * v; a0x0 = a0x0 + p.b; return a0x0; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 3> = [new P(), new P(), new P()]; let j = 1; ps[2].a = x; ps[1].b = y; const r = f(ps[j + 1], y); j = 0; ps[1].a = 5; return r + f(ps[j + 1], x) * 10; }`,
  ],
  [
    'a helper that writes a module variable',
    `"use typeshade";
let G: f32 = 1;
class Acc { s: f32 = 2; n: f32 = 0; }
function f(a: Acc, v: f32): f32 { let k = a.s * v; G = G + k; k = k + G; return k; }
export function t(x: f32, y: f32): f32 { G = 1; const a = new Acc(); a.s = x; const r = f(a, y); a.s = r; return f(a, 2) + G * 10; }`,
  ],
  [
    'an instance at module scope',
    `"use typeshade";
class Acc { s: f32 = 2; n: f32 = 0; }
let A: Acc;
function f(a: Acc, v: f32): f32 { let k = a.s * v; k = k + a.n; return k; }
export function t(x: f32, y: f32): f32 { A = new Acc(); A.s = x; A.n = y; const r = f(A, y); A.n = 4; return r + f(A, x) * 10; }`,
  ],
  [
    'method',
    `"use typeshade";
class Acc { s: f32 = 2; n: f32 = 0; at(v: f32): f32 { let k = this.s * v; k = k + this.n; return k; } both(v: f32): f32 { let q = this.at(v); q = q * 2; return q + this.at(q); } }
export function t(x: f32, y: f32): f32 { const a = new Acc(); a.s = x; const r = a.both(y); a.n = y; return r + a.both(x) * 10; }`,
  ],
  [
    'a never written array beside a kept helper',
    `"use typeshade";
function early(xs: array<f32, 4>, v: f32): f32 { if (xs[0] > v) { return xs[1] + 1; } let q = xs[2] * 3; for (let i = 0; i < 40; i++) { if (q > 900) { return q; } q = q * 1.5 + xs[i % 4]; } return q; }
function f(xs: array<f32, 4>, v: f32): f32 { let k = xs[0] * v; k = k + xs[3]; return k; }
export function t(x: f32, y: f32): f32 { const xs: array<f32, 4> = [x, y, 3, 4]; return early(xs, 5) + f(xs, y) + early(xs, 1) + f(xs, x); }`,
  ],
  [
    'a never written array read twice',
    `"use typeshade";
function f(xs: array<f32, 4>, v: f32): f32 { let k = 0.0; for (let i = 0; i < 4; i++) { if (xs[i] > v) { k = k + xs[i]; } } return k; }
export function t(x: f32, y: f32): f32 { const xs: array<f32, 4> = [x, y, 3, 4]; return f(xs, y) + f(xs, x) * 10; }`,
  ],
  [
    'an element whose index the helper writes by name',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
let J: i32 = 0;
function f(p: P, v: f32): f32 { J = J + 1; let k = p.a * v; k = k + f32(J); return k; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 3> = [new P(), new P(), new P()]; ps[0].a = 5; ps[1].a = 100; ps[2].a = x; J = 0; return f(ps[J], y) + f(ps[J], 2) * 10; }`,
  ],
  [
    'an element whose index a function called by the helper writes',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
let J: i32 = 0;
function step(v: f32): f32 { J = J + 1; let r = v; for (let i = 0; i < 40; i++) { if (r > 90) { return r; } r = r * 2 + 1; } return r; }
function f(p: P, v: f32): f32 { const s = step(v + 9); let k = p.a * v; k = k + s; return k; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 3> = [new P(), new P(), new P()]; ps[0].a = 5; ps[1].a = 100; ps[2].a = x; J = 0; return f(ps[J], y) + f(ps[J], 2) * 10; }`,
  ],
];

describe('inline() lifts a helper that only reads its object parameter on WGSL (issue 2382)', () => {
  for (const [label, source] of CASES) {
    it(`reads the caller's place and keeps the value at every level: ${label}`, () => {
      const { result } = bothTake(source);
      const expected = typescriptValues(source);
      expect(oracleValues(result.module)).toEqual(expected);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        let seen: ModuleDecl | undefined;
        const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (seen = m) };
        const { code } = emitModuleLowered(
          result.module,
          wgslBackend,
          { plugins: [inline(), capture] },
          level,
        );
        expect(oracleValues(seen!)).toEqual(expected);
        expect(code).not.toMatch(/fn (f|g|sum|Acc_at|Acc_both)\(/);
        expect(code).not.toMatch(/_inl\d+_a\d+ = (a|b|o|A|ps|xs)\b/);
      }
    });
  }

  it('evaluates a computed index once, before the lifted body', () => {
    const { result } = bothTake(`"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function f(p: P, v: f32): f32 { let k = p.a * v; k = k + p.b; return k; }
export function t(x: f32, y: f32): f32 {
  let ps: array<P, 3> = [new P(), new P(), new P()];
  let j = 1;
  ps[2].a = x;
  return f(ps[j + 1], y);
}
`);
    const code = emitModule(result.module, { plugins: [inline()] });
    expect(code).toContain('let _inl0_a0x0 = (j + 1);');
    expect(code).toContain('ps[_inl0_a0x0].a');
  });

  it('keeps a helper that writes its object parameter', () => {
    const { result } = bothTake(`"use typeshade";
class Acc { s: f32 = 2; n: f32 = 0; }
function put(a: Acc, v: f32): f32 { a.s = a.s + v; let k = a.s; k = k * 2; return k; }
export function t(x: f32, y: f32): f32 { const a = new Acc(); return put(a, x) + put(a, y); }
`);
    const code = emitModule(result.module, { plugins: [inline()] });
    expect(code).toContain('fn put(a: ptr<function, Acc>, v: f32)');
  });

  it('reads an element of a storage and a uniform binding in place', () => {
    const { result } = bothTake(`"use typeshade";
interface Q { a: f32; b: vec2; }
declare const S: storage<array<Q, 8>, "read">;
declare const U: uniform<Q>;
function f(p: Q, v: f32): f32 { let k = p.a * v; k = k + p.b.y; return k; }
export function t(i: u32, y: f32): f32 { return f(S[i + 1], y) + f(U, y); }
`);
    const code = emitModule(result.module, { plugins: [inline()] });
    expect(code).not.toMatch(/fn f/);
    expect(code).toContain('U.b.y');
    expect(code).not.toMatch(/= (S\[[^\]]*\]|U);/);
  });
});

describe('inline() settles the constant expressions that it makes (issue 2517, Rule 11.27)', () => {
  const wgslOf = (source: string): string =>
    emitModule(bothTake(source).result.module, { plugins: [inline()] });

  it('writes no integer division by a constant zero', () => {
    const code = wgslOf(`"use typeshade";
function g(v: u32, w: u32): u32 { let k = v / w; k = k + 1; return k; }
export function t(x: u32): u32 { return g(5, 0) + g(x, 2); }
`);
    expect(code).not.toContain('fn g');
    expect(code).not.toContain('/ 0u');
  });

  it('gives a smoothstep with equal constant edges its step', () => {
    const code = wgslOf(`"use typeshade";
function g(a: f32, b: f32, v: f32): f32 { let k = smoothstep(a, b, v); k = k + 1; return k; }
export function t(x: f32, y: f32): f32 { return g(1, 1, x) + g(x, y, 2); }
`);
    expect(code).not.toContain('smoothstep(1.0, 1.0');
    expect(code).not.toContain('fn g');
  });

  it('binds a constant index past the end of an array to a let', () => {
    const code = wgslOf(`"use typeshade";
function f(xs: array<f32, 4>, v: u32): f32 { let k = xs[v]; k = k + xs[v + 1]; return k; }
export function t(x: f32, i: u32): f32 {
  let xs: array<f32, 4> = [x, 2, 3, 4];
  xs[1] = 3;
  return f(xs, 3) + f(xs, i);
}
`);
    expect(code).not.toMatch(/fn f/);
    expect(code).toMatch(/let _c\d+ = \(3u \+ 1u\);/);
  });
});
