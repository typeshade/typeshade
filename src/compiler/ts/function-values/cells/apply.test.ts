import { describe, expect, it } from 'bun:test';
import { emitModule, wgslBackend } from '../../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../../core/emit.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothTake } from '../../../../testing/both-halves.js';

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y), 0., 0., 1.); }';

const CASES: readonly (readonly [string, string, readonly number[]])[] = [
  [
    'a function that takes a cell and has a name that WGSL reserves',
    `interface P { k: f32 }
type F = (a: f32) => f32;
function mk(p: P, q: P): F { q.k += 5; return (a: f32) => { p.k += 1; return p.k + a; }; }
function bump(p: P): f32 { p.k += 1; return p.k; }
function use(p: P, q: P, v: f32): f32 { const g: F = mk(p, q); q.k = q.k + v; return g(1) + q.k * 10; }
function t(x: f32, y: f32): f32 { const p: P = { k: x }; const q: P = { k: y }; const a = use(p, q, bump(q) + bump(p)); return a + p.k * 1000 + q.k * 100000; }`,
    [805086, 1303134],
  ],
  [
    'a number in a cell, read on the left of a call behind ??',
    `function t(x: f32, y: f32): f32 { let c = x; const up = (a: f32): f32 => { c += a; return c; };
  const o = (a: f32): f32 | undefined => { const g = up; return g(a); };
  return c + (o(1) ?? 3) * 10 + c * 100 + (c > 2 && (o(2) ?? 0) > 1 ? c * 1000 : 0); }`,
    [6443, 221],
  ],
  [
    'a default that a parameter hides, around a variable in a cell',
    `let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function t(x: f32, y: f32): f32 { B = 5; const m = (B: f32): f32 => { let q = B; const g = (a: f32): f32 => { q += a; return d(q); }; const h = g; return h(1) + d(q) * 10 + B * 100; }; return m(x); }`,
    [399, 177],
  ],
  [
    'a new object that takes a cell, with a call behind ?? in it',
    `interface P { k: f32 }
let n: f32 = 1;
function e(): f32 | undefined { n += 10; return n; }
function hold(p: P, v: f32): f32 { const g = (a: f32): f32 => { p.k += a; return p.k; }; const h = g; return h(v) + p.k * 10; }
function t(x: f32, y: f32): f32 { n = 1; return n + hold({ k: e() ?? 1 }, n) * 1000 + n * 7; }`,
    [242078, 242078],
  ],
  [
    'a variable in a cell, read by a literal whose fields are written in another order',
    `interface R { a: f32; b: f32 }
function t(x: f32, y: f32): f32 { let c = x; const up = (a: f32): f32 => { c += a; return c; }; const g = up; const r: R = { b: g(1), a: c }; return r.a * 100 + r.b + c * 10000; }`,
    [40404, 20202],
  ],
];

describe('a variable in a cell keeps the order and the names of the code around it (Rule 8.17)', () => {
  for (const [label, source, want] of CASES)
    it(`gives the TypeScript value on the oracle and at every level: ${label}`, () => {
      const { result } = bothTake(`"use typeshade";\n${source}\n${ENTRY}\n`);
      const values = (m: typeof result.module): unknown[] => {
        const { fs } = compileModule(m, { precision: 'f32' }).fns;
        return [
          [3, -1.5],
          [1, 2],
        ].map((uv) => (fs!(uv) as number[])[0]);
      };
      expect(values(result.module)).toEqual([...want]);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const { lowered } = emitModuleLowered(result.module, wgslBackend, undefined, level);
        expect(values(lowered)).toEqual([...want]);
      }
    });

  it('calls the function that WGSL renames by its new name', () => {
    const { result } = bothTake(`"use typeshade";\n${CASES[0]![1]}\n${ENTRY}\n`);
    expect(emitModule(result.module)).not.toMatch(/\buse\(/);
  });
});
