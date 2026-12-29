import type { Program } from './programs.js';

export const OBJECT_PROGRAMS: readonly Program[] = [
  {
    name: 'method-object',
    targets: [
      'method-object',
      'pointer-copy',
      'returned-destination',
      'sequencing',
      'callee-suffix',
      'method-function',
    ],
    renames: ['v', 'x'],
    source: `"use typeshade";
class P {
  a: f32 = 1;
  up(v: f32): f32 { this.a = this.a + v; return this.a; }
}
let A: P;
function g(o: P): f32 { return o.up(2) + o.up(3) * 10; }
export function t(x: f32, y: f32): f32 {
  A = new P();
  const q = new P();
  q.a = x;
  return g(q) + A.a * y;
}
`,
  },
  {
    name: 'constructor-into',
    targets: ['method-object', 'cell-element', 'method-function'],
    renames: ['k', 'x'],
    source: `"use typeshade";
class In {
  n: f32 = 0;
  bump(k: f32): f32 { this.n += k; return this.n; }
}
class Out {
  items: array<In, 2> = [new In(), new In()];
}
function run(o: Out): f32 {
  let i: u32 = 0;
  return o.items[i].bump(2);
}
@fragment export function fs(x: location<0, f32>): vec4 {
  const o = new Out();
  return vec4(run(o), x, 0, 1);
}
`,
  },
  {
    name: 'tagged-dispatch',
    targets: ['method-object', 'dispatcher', 'dispatch-receiver', 'tagged-value'],
    renames: ['k', 'x'],
    source: `"use typeshade";
interface S { get a(): f32; set a(v: f32); area(): f32 }
class G implements S {
  a: f32 = 3;
  area(): f32 { return this.a * 2; }
}
class H implements S {
  a: f32 = 4;
  area(): f32 { return this.a * 3; }
}
function t(k: f32): f32 {
  let s: S = new H();
  if (k > 1) { s = new G(); }
  s.a += k;
  return s.a + s.area();
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(t(x), 0, 0, 1); }
`,
  },
  {
    name: 'class-upcast',
    targets: ['common-subexpression', 'method-function'],
    renames: ['derived', 'x'],
    source: `"use typeshade";
class Material {
  value: f32;
  constructor(value: f32) { this.value = value; }
  response(): f32 { return this.value * 2; }
}
class Leaf extends Material {
  extra: f32;
  constructor(value: f32, extra: f32) { super(value); this.extra = extra; }
}
function returned(k: f32): Material { return new Leaf(k, 8); }
function consume(m: Material): f32 { return m.response(); }
@fragment export function fs(x: location<0, f32>): vec4 {
  const derived = new Leaf(x, 9);
  const viewed: Material = derived;
  return vec4(consume(derived), viewed.response(), returned(x).response(), 1);
}
`,
  },
  {
    name: 'generic-specialization',
    targets: ['specialization', 'inline-argument'],
    renames: ['s', 'x'],
    source: `"use typeshade";
class Span<T> {
  lo: T;
  hi: T;
  constructor(lo: T, hi: T) {
    this.lo = lo;
    this.hi = hi;
  }
}
@fragment export function fs(x: location<0, f32>): vec4 {
  const s = new Span<f32>(x, 1);
  const t = new Span<vec2>(vec2(x), vec2(1));
  return vec4(t.hi, s.lo, s.hi);
}
`,
  },
  {
    name: 'static-upcast',
    targets: ['base-view'],
    renames: ['shiny', 'x'],
    source: `"use typeshade";
class Material {
  rough: f32 = 0.5;
  score(): f32 { return weigh(this); }
}
function weigh(m: Material): f32 { return m.rough * 2; }
class Presets extends Material { static SHINY = 0.1; }
export function t(x: f32): f32 {
  const shiny = x + Presets.SHINY;
  return shiny;
}
`,
  },
];
