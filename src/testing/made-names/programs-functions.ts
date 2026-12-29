import type { Program } from './programs.js';

export const FUNCTION_PROGRAMS: readonly Program[] = [
  {
    name: 'function-value-cells',
    targets: ['function-type', 'cell-struct', 'cell-index', 'captured-helper', 'closure-function'],
    renames: ['k', 'a', 'x'],
    source: `"use typeshade";
function c(start: f32): f32 {
  let k = start;
  const add = (a: f32): f32 => { k += a; return k; };
  const g = add;
  return g(1) + add(2);
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(c(x), 0, 0, 1); }
`,
  },
  {
    name: 'function-value-choice',
    targets: ['callback', 'array-method', 'specialized-caller'],
    renames: ['s', 'v'],
    source: `"use typeshade";
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2, 3];
  let s = 0;
  xs.forEach(k > 1 ? (v: f32) => { s += v; } : (w: f32) => { s -= w * 2; });
  return s;
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(go(x), go(2), 0, 1); }
`,
  },
  {
    name: 'function-value-widened',
    targets: [
      'held-callback',
      'widened-parameter',
      'match-result',
      'module-value',
      'select',
      'specialized-caller',
      'error-stop',
      'returned-destination',
    ],
    renames: ['g', 'o'],
    also: [
      ['h', 'record-binding'],
      ['x', 'record-word'],
      ['x', 'part-helper'],
    ],
    source: `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function op2(a: f32, b: f32): f32 { return a * 10 + b; }
function part(h: Op, z: f32): F { return (a: f32) => h(a, z); }
@fragment export function fs(x: location<0, f32>): vec4 {
  const o = x;
  const f: F = sq;
  const g: Op = o > 100 ? op2 : f;
  const h = part(g, 3);
  return vec4(h(2));
}
`,
  },
  {
    name: 'function-value-held-once',
    targets: ['held-callee', 'optional', 'entry-output'],
    renames: ['z', 'k'],
    source: `"use typeshade";
let n: f32 = 0;
function bump(z: f32): f32 { n = (n * 7 + z) % 997; return z; }
function mk(z: f32): (a: f32) => f32 {
  return n > 5 ? (a: f32): f32 => a + z : (a: f32): f32 => a * z;
}
function sum(z: f32): (a?: f32, b?: f32) => f32 {
  return n > 5 ? (a?: f32): f32 => (a ?? 4) + z : (a?: f32, b?: f32): f32 => (a ?? 3) * z - (b ?? 2);
}
@fragment export function fs(x: location<0, f32>): vec4 {
  let k = x;
  while (mk(bump(1))(1) < 9 && k < 20) { k += 1; }
  const r = mk(bump(8))(bump(3));
  const s = sum(k)();
  return vec4(n, r, s, k);
}
`,
  },
  {
    name: 'method-values',
    targets: ['method-function', 'callback'],
    renames: ['a', 'y', 'c'],
    source: `"use typeshade";
class C {
  a: f32 = 1;
  constructor(a: f32) { this.a = a; }
  m(y: f32): f32 { return y + this.a; }
  static s(y: f32): f32 { return y + 1; }
}
export function h(x: f32): f32 {
  function C_s(y: f32): f32 { return y * 7; }
  const c = new C(2);
  const f = C.s;
  const g = c.m;
  return f(x) * 10 + g(x) + C_s(x);
}
`,
  },
  {
    name: 'array-methods',
    targets: ['array-method', 'callback-local', 'callback-function'],
    renames: ['doubled', 'a'],
    source: `"use typeshade";
export function f(xs: array<f32, 3>, bias: f32): f32 {
  const doubled = xs.map((v) => v * 2 + bias);
  const total = doubled.reduce((a, b) => a + b);
  const found = xs.findIndex((v) => v > bias);
  let count = 0;
  doubled.forEach((v) => { count += v; });
  const all = xs.every((v) => v > 0);
  return total + f32(found) + count + select(0, 1, all) + max(doubled) + min(xs);
}
`,
  },
  {
    name: 'recursion',
    targets: [
      'recursion-stack',
      'error-result',
      'error-stop',
      'record-binding',
      'record-word',
      'record-out',
      'float-cast',
      'short-circuit',
    ],
    renames: ['d', 'x'],
    source: `"use typeshade";
function g(depth: u32): f32 { return f(depth); }
function f(d: u32, a: f32 = 2): f32 {
  let kept = a;
  if (d > 0) { kept += g(d - 1); }
  return kept * 2;
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(g(u32(x)), 0, 0, 1); }
`,
  },
  {
    name: 'array-methods-on-storage',
    targets: ['array-method', 'accumulator', 'callback-function'],
    renames: ['gain', 'a'],
    source: `"use typeshade";
export function run(xs: f32[], out: f32[], gain: f32) {
  for (let i: u32 = 0; i < out.length; i++) {
    const local: array<f32, 3> = [xs[i], gain, 1];
    const scaled = local.map((v) => v * gain);
    out[i] = scaled.reduce((a, b) => a + b, 0);
  }
}
`,
  },
];
