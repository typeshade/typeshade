export interface Program {
  readonly issue: number;
  readonly form: string;
  readonly source: string;
  readonly args: readonly number[];
  readonly endless?: true;
}

const p = (issue: number, form: string, source: string, x = 3): Program => ({
  issue,
  form,
  source: `"use typeshade";\n${source}\n`,
  args: [x],
});

const LOOP2630 = `class Q { a: f32 = 1.; }
function bump(q: Q): f32 { q.a += 1.; return q.a; }
function g(a: f32, b: f32): f32 { return a + b * 10.; }`;
const REPLACED = `class P { a: f32 = 1.; set(v: f32): void { this.a = v; } }
let A: P;
function r(): f32 { A = new P(); return 9.; }`;
const ARRAY2733 = `let ga: array<f32, 2> = [1., 2.];
function nA(): f32 { ga = [31., 41.]; return 7.; }
function nI(): i32 { ga = [31., 41.]; return 1; }
function put(p: array<f32, 2>, x: f32): void { p[1] = x; }
class S { v: array<f32, 2> = [1., 2.]; put(x: f32): void { this.v[1] = x; } }
class C { q: array<f32, 2> = [1., 2.]; set p(x: f32) { this.q[1] = x; } }
class D { c: C = new C(); }
function rd(d: D): f32 { const c = new C(); c.q = [31., 41.]; d.c = c; return 7.; }`;
const MAYBE = `let ga: array<f32, 2> = [1., 2.];
let gw: array<vec2, 2> = [vec2(1., 2.), vec2(3., 4.)];
let n: f32 = 0.;
function maybe(): f32 | undefined { n += 10.; return 7.; }`;
const INNER = `class Inner { f: f32 = 0.; a: array<f32, 2> = [0., 1.]; }
let gz: array<f32, 2> = [1., 2.];
let n: f32 = 0.;
function lookInner(): Inner | undefined { const i = new Inner(); i.f = n; return i; }
function first(a: f32): f32 { return a * 2.; }`;
const TRACE = `let n: f32 = 0.;
function g(k: f32): f32 { n = n * 10. + k; return k; }`;
const HELD = `type F = (a: f32) => f32;
let B: f32 = 5.;
function wB(a: f32): f32 { B += 1.; return a; }
function sq(a: f32): f32 { return a * 0.5; }`;
const MODULE_ARRAY = `let ga: array<f32, 3> = [1., 2., 3.];
function get(): array<f32, 3> { return ga; }
function bump(): void { ga[0] = ga[0] + 10.; }
function two(a: array<f32, 3>, b: f32): f32 { return a[0] * 100. + b; }
function bv(): f32 { bump(); return 1.; }
function bi(): i32 { bump(); return 0; }
class G { v: f32 = 1.; geta(k: f32): f32 { return this.v * 10. + k; } }
let gp: G;
function getp(): G { return gp; }
function bz(): f32 { gp.v = 5.; return 2.; }`;

export const PROGRAMS: readonly Program[] = [
  p(
    2630,
    'an object read beside the call that writes it, in an update',
    `${LOOP2630}
export function t(x: f32): f32 { const q = new Q(); let s = 0.;
  for (let i = 0.; i < 60.; i += g(q.a, bump(q))) { s += i + 1.; } return s; }`,
  ),
  p(
    2630,
    'a module object replaced in an update',
    `class Q { a: f32 = 1.; }
let A: Q;
function w(): f32 { const b = new Q(); b.a = A.a + 5.; A = b; return 1.; }
function f(q: Q, k: f32): f32 { return q.a + k; }
export function t(x: f32): f32 { let s = 0.; A = new Q();
  for (let i = 0.; i < 30.; i += f(A, w())) { s += i; } return s; }`,
  ),
  p(
    2632,
    'a default that writes, two calls',
    `let B: f32 = 5.;
function w(): f32 { B = B + 1.; return B; }
function d(i: f32, v: f32 = w()): f32 { return v * 10. + i; }
export function t(x: f32): f32 { B = 5.; return d(1.) + d(2.) * 100.; }`,
  ),
  p(
    2656,
    'a field of a replaced object, =',
    `${REPLACED}
export function t(x: f32): f32 { A = new P(); A.a = r(); return A.a; }`,
  ),
  p(
    2656,
    'a field of a replaced object, +=',
    `${REPLACED}
export function t(x: f32): f32 { A = new P(); A.a += r(); return A.a; }`,
  ),
  p(
    2656,
    'a method of a replaced object',
    `${REPLACED}
export function t(x: f32): f32 { A = new P(); A.set(r()); return A.a; }`,
  ),
  p(
    2733,
    'fill',
    `${ARRAY2733}
export function t(x: f32): f32 { ga.fill(nA()); return ga[0] * 100. + ga[1]; }`,
  ),
  p(
    2733,
    'an argument that is written',
    `${ARRAY2733}
export function t(x: f32): f32 { put(ga, nA()); return ga[0] * 100. + ga[1]; }`,
  ),
  p(
    2733,
    'a method of a replaced local',
    `${ARRAY2733}
export function t(x: f32): f32 { let s = new S();
  const h = (): f32 => { const o = new S(); o.v = [31., 41.]; s = o; return 7.; };
  s.put(h()); return s.v[0] * 100. + s.v[1]; }`,
  ),
  p(
    2733,
    'a setter of a replaced field',
    `${ARRAY2733}
export function t(x: f32): f32 { const d = new D(); d.c.p = rd(d); return d.c.q[0] * 100. + d.c.q[1]; }`,
  ),
  p(
    2733,
    'a read by an index that replaces',
    `${ARRAY2733}
export function t(x: f32): f32 { return ga[nI()]; }`,
  ),
  p(
    2733,
    'two reads, one by an index that replaces',
    `${ARRAY2733}
export function t(x: f32): f32 { return ga[0] + ga[nI()]; }`,
  ),
  p(
    2772,
    'a list element',
    `${MAYBE}
export function t(x: f32): f32 { const q = [ga[0], maybe() ?? 3.]; return n + q[1] * 100.; }`,
  ),
  p(
    2772,
    'the index of a member read',
    `${MAYBE}
export function t(x: f32): f32 { const v = gw[i32((maybe() ?? 1.) * 0.)].x; return n + v * 100.; }`,
  ),
  p(
    2772,
    'the start of a for',
    `${MAYBE}
export function t(x: f32): f32 { let s = 0.; for (let i = maybe() ?? 3.; i < 60.; i += 20.) { s += i; } return n + s * 100.; }`,
  ),
  p(
    2773,
    'an argument of a call inside an index',
    `${INNER}
export function t(x: f32): f32 { return gz[i32(first(lookInner()?.f ?? 3.) * 0.)]; }`,
  ),
  p(
    2773,
    'a user call inside a builtin',
    `${INNER}
function add(a: f32, b: f32): f32 { return a + b; }
export function t(x: f32): f32 { return max(add(1., lookInner()?.f ?? 2.), 1.); }`,
  ),
  p(
    2773,
    'the text of the issue, with an object literal',
    `interface Inner { f: f32; a: array<f32, 2>; }
let gz: array<f32, 2> = [1., 2.];
let n: f32 = 0.;
function lookInner(): Inner | undefined { return { f: n, a: [n, n + 1.] }; }
function first(a: f32): f32 { return a * 2.; }
export function t(x: f32): f32 { return gz[i32(first(lookInner()?.f ?? 3.) * 0.)]; }`,
  ),
  p(
    3165,
    'a getter behind ?. that returns an optional',
    `function id(a: f32 | undefined): f32 { return a ?? 4.; }
class G { v: f32 = 3.; get o(): f32 | undefined { return this.v > 2. ? this.v : undefined; } }
function mk(x: f32): G | undefined { return x > 0. ? new G() : undefined; }
export function t(x: f32): f32 { const g = mk(x); let s = 0.;
  for (let i = 0.; i < 9.; i += id(g?.o)) { s += i; } return s; }`,
  ),
  p(
    2785,
    'a default that writes, two calls',
    `let n: f32 = 0.;
function bump(): f32 { n += 1.; return n; }
function dd(a: f32, b: f32 = bump()): f32 { return a + b; }
export function t(x: f32): f32 { const s = dd(1.) + dd(1.); return s * 10. + n; }`,
  ),
  p(
    2796,
    'a captured variable of a held function',
    `function first(a: f32): f32 { return a * 2.; }
let n: f32 = 0.;
export function t(x: f32): f32 { let c = 1.;
  const q = (y: f32): f32 => c * 10. + y;
  const h = (): f32 => { c += 1.; return 1.; };
  const g: (a: f32) => f32 = n < 1. ? q : first;
  return g(h()); }`,
  ),
  p(
    2855,
    'a void arrow with a product as its body',
    `class A { n: f32 = 0.; bump(): f32 { this.n += 1.; return this.n; } }
function go(f: () => void): void { f(); }
export function t(x: f32): f32 { const a = new A(); go(() => a.bump() * 2.); return a.n; }`,
  ),
  p(
    2866,
    'a default before a later argument that writes',
    `let n: f32 = 0.;
function bump(): f32 { n = 100.; return 10.; }
function r3(a: f32, b: f32 = n, c: f32): f32 { return a + b + c; }
function mb(c: f32): f32 | undefined { return c > 0. ? c : undefined; }
export function t(x: f32): f32 { n = 0.; const o = mb(-1.); return r3(1., o, bump()); }`,
  ),
  p(
    2906,
    'the left of ?? after a call',
    `let c: f32 = 0.;
function k(y: f32): f32 { c = c * 10. + 1.; return c; }
function q(): f32 | undefined { c = c * 10. + 2.; return c > 1000. ? undefined : c; }
export function t(x: f32): f32 { return k(1.) * 100. + (q() ?? 7.); }`,
  ),
  p(
    2928,
    'a held call as the argument of a held call',
    `${HELD}
export function t(x: f32): f32 { B = 5.; const g: array<F, 2> = [wB, sq]; const r = g[1](g[0](x)); return r + B * 100.; }`,
  ),
  p(
    2928,
    'an optional call as the argument of a held call',
    `${HELD}
function oB(): f32 | undefined { B += 1.; return B; }
export function t(x: f32): f32 { B = 5.; const g: array<F, 2> = [wB, sq]; const r = g[1](oB() ?? x); return r + B * 100.; }`,
  ),
  p(
    2928,
    'held closures',
    `type F = (a: f32) => f32;
export function t(x: f32): f32 { let c = 1.;
  const a = (y: f32): f32 => { c += y; return c; };
  const b = (y: f32): f32 => c * 10. + y;
  const h: array<F, 2> = [a, b]; return h[1](h[0](c)); }`,
  ),
  p(
    2971,
    'an optional number in the index of a receiver',
    `${TRACE}
function onum(k: f32): f32 | undefined { if (k < 0.) { return undefined; } return g(k); }
class V { v: f32 = 1.; bump(k: f32): f32 { this.v += k; return this.v; } }
export function t(x: f32): f32 { const vs: array<V, 3> = [new V(), new V(), new V()];
  vs[i32(onum(1.) ?? 2.)].bump(6.); return n; }`,
  ),
  p(
    2972,
    'a default that writes, two calls',
    `${TRACE}
function dd(a: f32, b: f32 = g(9.)): f32 { return a + b; }
export function t(x: f32): f32 { const r = dd(1.) + dd(2.); return n; }`,
  ),
  p(
    2972,
    'a default that writes, a nested call',
    `${TRACE}
function dd(a: f32, b: f32 = g(9.)): f32 { return a + b; }
export function t(x: f32): f32 { const r = dd(dd(1.)); return n; }`,
  ),
  p(
    2973,
    'the length of a list of a new object',
    `${TRACE}
class U { v: f32; xs: array<f32, 3> = [1., 2., 3.]; constructor(k: f32) { this.v = k; } }
export function t(x: f32): f32 { const r = f32(new U(g(1.)).xs.length); return n + r * 10.; }`,
  ),
  p(
    2995,
    '??= on an element by an index that writes',
    `class Cell { v: f32 = 0.; }
class O { c: array<f32 | undefined, 4> = [undefined, undefined, undefined, undefined]; }
function ixs(d: Cell): u32 { d.v += 1.; return u32(d.v); }
export function t(x: f32): f32 { const o = new O(); const d = new Cell(); o.c[ixs(d)] ??= 1.;
  return d.v + (o.c[1] ?? 5.) * 10. + (o.c[2] ?? 5.) * 100.; }`,
  ),
  p(
    3008,
    'for...of over an array that a held closure replaces',
    `export function t(x: f32): f32 {
  let a: array<f32, 2> = [1., 2.]; let s = 0.;
  const g = (): void => { a = [7., 8.]; }; const h = g;
  for (const y of a) { s += y; h(); } return s; }`,
  ),
  p(
    3052,
    'a held call whose argument tests a union',
    `let s: f32 = 0.; function g(z: f32): f32 { s = s * 7. + z; return z; }
function e(z: f32): f32 | undefined { g(z); return z > 4. ? undefined : z; }
function add(z: f32, y: f32): f32 { return z + y * 3.; }
function sb(z: f32, y: f32): f32 { return z - y; }
export function t(x: f32): f32 { s = 0.;
  const h: (z: f32, y: f32) => f32 = x > 2. ? add : sb;
  const c: f32 | vec2 = x > 2. ? 3. : vec2(1., 2.);
  const r = h(g(1.), (e(5.) ?? 6.) + (typeof c === 'number' ? 2. : 3.)); return s; }`,
  ),
  p(
    3064,
    'a chosen object that a later argument writes',
    `class P { a: f32 = 1.; b: f32 = 2.; }
function wp(p: P, k: f32): f32 { p.a = p.a + k + 1.; return p.a; }
function rp(p: P, k: f32): f32 { return p.b + k; }
function sum(p: P, k: f32): f32 { return p.a * 10. + k; }
export function t(x: f32): f32 { const q = new P(); const r = new P(); const h = x > 0. ? wp : rp;
  return sum(x > 1. ? q : r, h(q, x)) + r.a; }`,
  ),
  p(
    3078,
    'a float % in the argument of a held call',
    `let g: f32 = 0.;
function w(x: f32): f32 { for (let i: i32 = 0; i < 9; i++) { g += 1.; } return x; }
function p(x: f32): f32 { return x + 2.; }
function r(x: f32): f32 { return x * 2.; }
export function t(x: f32): f32 { const k = x > 1. ? p : r; const v = k(w(x) % 31.); return v + g * 100.; }`,
    0,
  ),
  p(
    3144,
    'a chosen struct in the update',
    `interface T3 { a: f32; b: f32; }
export function t(x: f32): f32 { const s: T3 = { a: 1., b: 1. }; const u: T3 = { a: 1., b: 2. }; let r: f32 = 0.;
  for (let i: u32 = 0; i < 6; i += u32((i < 2 ? s : u).b) + 1) { r += 1.; } return r; }`,
  ),
  p(
    3144,
    'a chosen struct in the init',
    `interface T3 { a: f32; b: f32; }
class P { k: f32 = 0.; }
function inc(p: P): f32 { p.k += 1.; return p.k; }
export function t(x: f32): f32 { const s: T3 = { a: 1., b: 1. }; const u: T3 = { a: 1., b: 2. }; let r: f32 = 0.; const p = new P();
  for (let i: u32 = u32((inc(p) > 0. ? s : u).b); i < 6; i++) { r += 1.; } return r + p.k * 10.; }`,
  ),
  p(
    3165,
    'a chosen optional in the update',
    `function id(a: f32 | undefined): f32 { return a ?? 4.; }
export function t(x: f32): f32 { let s = 0.; for (let i = 0.; i < 9.; i += id(x > i ? 3. : undefined)) { s += i; } return s; }`,
  ),
  p(
    3165,
    'a chosen optional with a steady condition',
    `function id(a: f32 | undefined): f32 { return a ?? 4.; }
export function t(x: f32): f32 { let s = 0.; for (let i = 0.; i < 9.; i += id(x > 0. ? 3. : undefined)) { s += i; } return s; }`,
  ),
  p(
    3166,
    'a module array given back, then written',
    `${MODULE_ARRAY}
export function t(x: f32): f32 { return two(get(), bv()); }`,
  ),
  p(
    3166,
    'a module array given back, indexed by a writer',
    `${MODULE_ARRAY}
export function t(x: f32): f32 { return get()[bi()]; }`,
  ),
  p(
    3166,
    'a module object given back, method argument writes',
    `${MODULE_ARRAY}
export function t(x: f32): f32 { gp = new G(); return getp().geta(bz()); }`,
  ),
  p(
    3181,
    'opt === f()',
    `let n: f32 = 0.;
function g(z: f32): f32 { n = n * 7. + z; return z; }
export function t(x: f32): f32 { const o: f32 | undefined = x > 2. ? 5. : undefined;
  if (o === g(5.)) { return n + 100.; } return n; }`,
    1,
  ),
  p(
    3164,
    'r?.k[f()]',
    `class R { v: f32 = 3.; k: array<f32, 2> = [1., 2.]; }
export function t(x: f32): f32 { let r: R | undefined = new R();
  const f = (): i32 => { if (r !== undefined) { r.k[1] = 50.; } return 1; };
  return r?.k[f()] ?? 7.; }`,
  ),
  p(
    3164,
    'a getter that writes behind a longer chain',
    `class R { v: f32 = 3.; get inc(): f32 { this.v += 1.; return this.v; } }
class Q { r: R; constructor() { this.r = new R(); } }
function op(i: f32): Q | undefined { return i > 0. ? new Q() : undefined; }
export function t(x: f32): f32 { const q = op(x); let s = q?.r.inc ?? 9.;
  s += (q?.r.inc ?? 1.) * 10. + (q?.r.v ?? 2.) * 100.; return s; }`,
    1,
  ),
  p(
    1271,
    'a local typed from a caller-decided call',
    `function m() { return 3; }
function q() { let k = 2; return m() * k; }
export function t(x: f32): f32 { const vi: u32 = 1; return x * q() + f32(vi + m()); }`,
    2,
  ),
  p(
    3251,
    'a right side of ?? that never runs',
    `class A { t: f32 = 0.; f: f32; p?: f32;
  constructor(q: f32) { this.p = q; this.t = this.p ?? this.f; this.f = q; } }
export function t(x: f32): f32 { const a = new A(x); return a.t; }`,
  ),
  p(
    3251,
    'an element of a list with this',
    `class A { t: f32 = 0.; f: f32;
  constructor(q: f32, G: A | undefined) { if (G !== undefined) { const xs: array<A, 2> = [G, this]; this.t = xs[0].f; } this.f = q; } }
export function t(x: f32): f32 { const g = new A(x, undefined); const a = new A(1., g); return a.t; }`,
  ),
];

const kernel = (body: string): string => `"use typeshade";
export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
${body}
  }
}
`;

export const KERNELS: readonly { issue: number; form: string; source: string }[] = [
  {
    issue: 2797,
    form: 'an element of unknown index beside a reduce',
    source: kernel(`    let c: array<f32, 3> = [0., 3., 5.];
    const r = c[1 + i % 2] + xs.reduce((a, x) => { c[0] += 1.; return a + x; }, 0.);
    out[i] = r + c[0];`),
  },
  {
    issue: 2917,
    form: 'a callback that replaces the written array',
    source: kernel(`    let la: array<f32, 2> = [1., 2.];
    la[1] = xs.reduce((p, q) => { la = [31., 41.]; return p + q; }, 0.);
    out[i] = la[0] * 100. + la[1];`),
  },
  {
    issue: 2917,
    form: 'a callback that replaces, in an index',
    source: kernel(`    let la: array<f32, 2> = [1., 2.];
    la[u32(xs.reduce((p, q) => { la = [31., 41.]; return 1.; }, 0.))] = 5.;
    out[i] = la[0] * 100. + la[1];`),
  },
  {
    issue: 2917,
    form: 'a callback that calls a closure which replaces',
    source: kernel(`    let la: array<f32, 2> = [1., 2.];
    const put = (): void => { la = [31., 41.]; };
    la[1] = xs.reduce((p, q) => { put(); return p + q; }, 0.);
    out[i] = la[0] * 100. + la[1];`),
  },
  {
    issue: 3048,
    form: 'a moved call beside a reduce',
    source: kernel(`    let c = 1.;
    const mb = (d: f32): f32 | undefined => { c += d; return c; };
    out[i] = c + (mb(1.) ?? 0.) + xs.reduce((a, x) => a + x, 0.);`),
  },
];
