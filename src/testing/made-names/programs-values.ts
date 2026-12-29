import type { Program } from './programs.js';

export const VALUE_PROGRAMS: readonly Program[] = [
  {
    name: 'sequencing',
    targets: ['sequencing', 'entry-output'],
    renames: ['unused', 'x'],
    source: `"use typeshade";
let n: f32 = 0;
function h(x: f32): f32 { n += x; return n; }
@fragment export function fs(x: location<0, f32>): vec4 {
  const unused = h(x);
  const xs: array<f32, 2> = [1, 2];
  let i: u32 = 0;
  xs[i] += h(1) + h(2);
  return vec4(h(x) + h(x), xs[0], unused, Math.cbrt(h(x)));
}
`,
  },
  {
    name: 'conversions',
    targets: ['integer-helper', 'float-cast'],
    renames: ['seed', 'cast'],
    source: `"use typeshade";
function g(n: i32): i32 { return n; }
export function run(seed: f32): i32 {
  let n = i32(seed);
  const cast = u32(seed);
  return g(i32(n)) + g(i32(cast)) + i32(n % 3) + countOneBits(n);
}
`,
  },
  {
    name: 'fp64',
    targets: ['fp64-guard', 'fp64-helper', 'fp64-type', 'fp64-temporary'],
    renames: ['ah'],
    source: `"use typeshade";
export function quotient(ah: f32, al: f32, bh: f32, bl: f32): f32 {
  return f32((f64(ah) + f64(al)) / (f64(bh) + f64(bl)));
}
export function lane(ah: f32, al: f32): f32 {
  const a = vec2f64(f64(1), f64(ah) + f64(al));
  const mixed = mix(a, a * a, 0.5);
  const rounded = round(length(normalize(mixed)));
  return f32(rounded + floor(a.y) + fract(a.x));
}
`,
  },
  {
    name: 'optional-values',
    targets: ['optional', 'common-subexpression'],
    renames: ['k', 'maybe', 'x'],
    source: `"use typeshade";
function pick(k?: f32, base?: f32): f32 { return (k ?? 1) + (base ?? 2); }
@fragment export function fs(x: location<0, f32>): vec4 {
  let maybe: f32 | undefined = undefined;
  if (x > 0) { maybe = x; }
  return vec4(pick(maybe), pick(), maybe ?? 3, 1);
}
`,
  },
  {
    name: 'large-zero',
    targets: ['large-zero'],
    renames: ['at'],
    source: `"use typeshade";
class C {
  a: array<f32, 100000>;
}
declare const s: storage<C, "read_write">;
@compute([1]) export function k(g: builtin<"global_invocation_id">): void {
  const at = g.x;
  s.a = array<f32, 100000>();
  s.a[at] = 1;
}
`,
  },
  {
    name: 'inlined-callbacks',
    targets: ['fused-local', 'entry-output'],
    renames: ['first', 'x'],
    source: `"use typeshade";
@fragment export function fs(x: location<0, f32>): vec4 {
  const xs: array<f32, 3> = [x, 2, 3];
  const ones = xs.map(() => 1);
  const [first, second] = xs;
  const sum = ones.reduce((total) => total + 1, 0);
  return vec4(sum, first, second, 1);
}
`,
  },
  {
    name: 'module-extremum',
    targets: ['storage-load'],
    renames: ['top', 'bias'],
    source: `"use typeshade";
declare const data: storage<array<f32, 64>, "read_write">;
export function peak(bias: f32): f32 {
  const top = max(data);
  return top + min(data) + bias;
}
`,
  },
  {
    name: 'builtin-helper',
    targets: ['builtin-helper'],
    renames: ['once', 'x'],
    source: `"use typeshade";
declare const buf: storage<array<f32>, "read_write">;
function bump(by: f32): f32 { buf[0] = buf[0] + by; return buf[0]; }
function cbrt(x: f32): f32 { return x * 2; }
export function h(x: f32): f32 {
  const once = Math.cbrt(bump(x));
  return once + cbrt(x);
}
`,
  },
  {
    name: 'callback-arity',
    targets: ['omitted-parameter', 'callback-function', 'specialized-caller'],
    renames: ['offset', 'q'],
    source: `"use typeshade";
function apply(f: (a: f32, b: f32) => f32, k: f32): f32 { return f(k, 2); }
export function t(x: f32): f32 {
  const offset = x * 2;
  return apply(() => offset, x) + apply((q) => q, x);
}
`,
  },
];
