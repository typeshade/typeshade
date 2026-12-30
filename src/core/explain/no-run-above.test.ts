import { describe, expect, it } from 'bun:test';
import { mostOfRuns, type Compared } from '../../testing/most-of-runs.js';

const RUNS = 1500;

const over = (all: readonly Compared[]): readonly Compared[] =>
  all.filter((c) => c.mostSeen > c.reported);

const equal = (all: readonly Compared[]): number =>
  all.filter((c) => c.mostSeen === c.reported).length;

const HEAD = `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
let calls = 0.;
function bump(x: f32): f32 { calls += 1.; return sin(x); }
class Disc {
  r: f32;
  constructor(r: f32) { this.r = r > 2. ? sqrt(r) : r; }
  area(x: f32): f32 { return sin(x) * this.r * x; }
}
class Ring extends Disc {
  w: f32 = 1.;
  area(x: f32): f32 { if (x > this.w) { return exp(exp(x)); } return x + this.w; }
}
type N = f32 | i32;
function next(v: N): N { return abs(v) + 1; }
function opt(x: f32, k?: f32): f32 { return sin(x) + (k ?? cos(x) * 2.); }
function set(x: f32, k?: f32): f32 { k ??= bump(x) * 3.; return k; }
function twice(f: (x: f32) => f32, x: f32): f32 { return f(x) + f(x + 1.); }
`;

const EVERY_FORM = `${HEAD}
function heavy(x: f32): f32 {
  if (x > .7) { return sin(x) * 2.; }
  let s = 0.;
  for (let i = 0; i < 6; i++) {
    if (s > 3.) { s = exp(exp(exp(s))); break; }
    if (s < -1.) { s += 1.; continue; }
    for (let j = 0; j < 3; j++) { if (s > 9.) { return s; } s = s + cos(x); }
  }
  return s;
}
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let a = uv.x;
  if (u.n == 0) { a = heavy(uv.x) + heavy(uv.y); }
  else if (bump(a) > 1. && cos(a) > 0.) { a = a > 2. ? sqrt(a) : a * a * a; }
  else { discard; }
  switch (u.n) {
    case 1: a = a + 1.; break;
    case 2:
    case 3: a = tan(tan(a)); break;
  }
  a = opt(a) + opt(a, 2.) + set(a);
  a = twice((x) => { if (x > 1.) { return sin(x); } return x * x * x; }, a);
  let s: Disc = new Disc(a);
  if (a > 1.) { s = new Ring(a); }
  a = s.area(a) + select(sin(a), cos(a), a > 1.);
  const n: N = a;
  a = f32(next(n));
  while (a < 40.) { if (a < 1.) { a += exp(a); continue; } a += 1.; }
  return vec4(a);
}
`;

const SMALL_FORMS = `${HEAD}
@fragment
export function fs(): vec4 {
  let a = u.k;
  for (let i = 0; i < 4; i++) {
    if (a > 1.) { a = exp(exp(exp(a))); break; }
    a = a > .5 ? sin(a) : opt(a);
  }
  if (a > 2.) { return vec4(set(a)); }
  a = a * 2.;
  return vec4(a);
}
`;

const A_RECURSION = `${HEAD}
function down(n: i32, x: f32): f32 {
  if (n < 1) { return x > 1. ? sin(x) : x; }
  let s = x;
  for (let i = 0; i < 3; i++) { if (s > 1.) { break; } s = cos(s); }
  return down(n - 1, s) * 2.;
}
@fragment
export function fs(): vec4 {
  let a = u.k;
  if (a > 1.) { a = down(u.n, a); } else { a = exp(a); }
  return vec4(a);
}
`;

describe('runs that take their arms at random (change 0230)', () => {
  it('goes above no number of a program that holds each form of a branch', () => {
    const all = mostOfRuns(EVERY_FORM, RUNS);
    expect(over(all)).toEqual([]);
    expect(all.length).toBeGreaterThan(70);
  });

  it('reaches every number of a small program', () => {
    const all = mostOfRuns(SMALL_FORMS, RUNS);
    expect(over(all)).toEqual([]);
    expect(equal(all)).toBe(all.length);
  });

  it('goes above no number of a target that runs a recursion as a loop', () => {
    const all = mostOfRuns(A_RECURSION, RUNS);
    expect(over(all)).toEqual([]);
    expect(all.map((c) => c.what)).toContain('fs in wgsl, math calls');
  });
});
