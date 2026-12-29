import { describe, expect, it } from 'bun:test';
import { mangle } from '../../emit-prod.js';
import { emitModule } from './wgsl.js';
import { bothTake } from '../../testing/both-halves.js';

const wgslOf = (source: string): string => bothTake(`"use typeshade";\n${source}`).result.wgsl!;

describe('the address space of a pointer parameter', () => {
  it('stays with a parameter whose type gets another spelling', () => {
    const wgsl = wgslOf(`type F = (a: f32) => f32;
function sq(a: f32): f32 { return a * a; }
@fragment export function fs(): vec4 {
  let b: F = sq;
  const z = 2.;
  const d: F = z > 1. ? (a: f32): f32 => b(a) + z : sq;
  b = (a: f32) => a;
  return vec4(d(2.), 0., 0., 1.);
}`);
    expect(wgsl).toContain('fs_value(&cells_');
    expect(wgsl).toMatch(/fn fs_value\w*\(b: ptr<private, /);
    expect(wgsl).not.toContain('ptr<function');
  });
  it('stays with a parameter whose type is named with a reserved word of WGSL', () => {
    const wgsl = wgslOf(`class filter { k: f32 = 1.; j: f32 = 2.; }
declare const b: storage<filter, "read_write">;
declare const o: storage<array<f32>, "read_write">;
function w(p: filter): void { for (let i = 0; i < 3; i++) { p.k += f32(i); } }
function r(p: filter): f32 { let t = 0.; for (let i = 0; i < 3; i++) { t += p.k * p.j; } return t; }
@compute([1]) export function main(): void { w(b); o[0] = r(b); }`);
    expect(wgsl).toMatch(/fn w\(p: ptr<storage, \w+, read_write>\)/);
    expect(wgsl).toMatch(/fn r\(p: ptr<storage, \w+, read_write>\)/);
    expect(wgsl).not.toContain('ptr<function');
  });
  it('stays with a parameter that mangle() renames', () => {
    const { result } = bothTake(`"use typeshade";
let xs: array<f32, 3> = [1., 2., 3.];
function sum(ys: array<f32, 3>, k: f32): f32 { let t = 0.; for (let i = 0; i < 3; i++) { t += ys[i] * k; } return t; }
@fragment export function fs(): vec4 { return vec4(sum(xs, 2.), sum(xs, 3.), 0., 1.); }`);
    const wgsl = emitModule(result.module!, { plugins: [mangle()] });
    expect(wgsl).toContain('(&xs, ');
    expect(wgsl).toContain('ptr<private, array<f32, 3>>');
    expect(wgsl).not.toContain('ptr<function');
  });
});

const mixed = (local: string): string => `class S { a: f32 = 1.; b: f32 = 2.; }
function mixin(o: S, r: S, k: i32): void { for (let i = 0; i < k; i++) { o.a += r.a * r.b; if (o.a > 9) { return; } } }
@fragment export function fs(x: location<0, f32>): vec4 {
  const ${local} = new S(); ${local}.a = x;
  const q = new S();
  mixin(q, ${local}, 2);
  return vec4(q.a, ${local}.a, 0., 1.);
}`;

describe('a read-only argument named like a parameter that the callee writes', () => {
  it('is handed by pointer, as under any other name (#3384)', () => {
    const named = wgslOf(mixed('o'));
    expect(named).toContain('mixin(&q, &o, 2);');
    expect(named).toBe(wgslOf(mixed('w')).replace(/\bw\b/g, 'o'));
  });

  it('is still passed by value when the callee writes the module variable by its name', () => {
    const wgsl = wgslOf(`class S { a: f32 = 1.; b: f32 = 2.; }
let G: S;
function mixin(r: S, k: i32): void {
  let t: f32 = 0;
  for (let i = 0; i < k; i++) { t += r.a; if (t > 9) { break; } }
  G.a += t;
}
@fragment export function fs(): vec4 { G = new S(); mixin(G, 2); return vec4(G.a); }`);
    expect(wgsl).not.toContain('mixin(&G');
  });
});
