const DECLARATIONS = `"use typeshade";
let n: f32 = 0.;
let s: f32 = 1.;
let on: bool = true;
let gw: array<f32, 2> = [7., 8.];
function note(id: f32): void { n += 1.; s = (s * 5. + id) % 4093.; }
class Q {
  w: f32;
  k: array<f32, 2>;
  constructor(a: f32) { this.w = a; this.k = [a + 1., a + 2.]; }
}
class P {
  v: vec2;
  q: Q;
  o: f32 | undefined;
  constructor(a: f32) { this.v = vec2(a, a + 1.); this.q = new Q(a + 2.); }
  get g(): f32 { return this.v.y; }
  set g(x: f32) { this.v.y = x; }
  get m(): f32 { this.v.x += 1.; return this.v.x + this.q.w; }
  bump(): f32 { this.v.x += 2.; return this.v.x; }
  hit(a: f32): void { this.q.w += a; }
  add(a: f32): f32 { return this.q.w + a; }
  at(j: i32): f32 { return this.q.k[j]; }
}
class Row {
  ps: array<P, 2>;
  fs: array<f32, 2>;
  constructor(a: f32) { this.ps = [new P(a), new P(a + 1.)]; this.fs = [a, a + 1.]; }
}
interface Pair { a: f32; b: f32; }
function h(): i32 | undefined { note(1.); return 0; }
function u(): i32 | undefined { note(2.); return undefined; }
function b(): bool { note(3.); return on; }
function c(): i32 { note(4.); return 1; }
function e(): f32 | undefined { note(5.); return 3.; }
function w(): f32 | undefined { note(6.); return undefined; }
function op(): P | undefined { note(7.); return new P(4.); }
function add(x: f32, y: f32): f32 { return x * 2. + y; }
function dflt(x: f32, y: f32 = 3.): f32 { return x * 3. + y; }
function rd(p: P): f32 { return p.v.x + p.q.k[1]; }
function wr(p: P): f32 { p.q.w += 1.; return p.q.w; }
function idx(x: i32, y: i32): i32 { return x * y; }
function call(f: () => f32): f32 { return f() + 1.; }
function one(a: f32): f32 { note(8.); return a; }
function two(a: f32): f32 { note(9.); return a + 1.; }
function into(p: P, a: f32): f32 { p.q.w += a; return p.q.w; }
function from(p: P, a: f32): f32 { return p.q.w * a; }
function times(i: i32, a: f32): f32 { return f32(i) * a; }
function plus(i: i32, a: f32): f32 { return f32(i) + a; }
`;

const functionOf = (name: string, body: string): string => `
export function ${name}(): f32 {
  n = 0.; s = 1.; on = true; gw = [7., 8.];
  let ls: array<P, 2> = [new P(1.), new P(5.)];
  let rows: array<Row, 2> = [new Row(2.), new Row(4.)];
  let xs: array<f32, 2> = [1., 2.];
  let ns: array<i32, 2> = [1, 0];
  let vs: array<vec2, 2> = [vec2(1., 2.), vec2(3., 4.)];
  let r: f32 = 0.;
  ${body}
  let a: f32 = r * 3. + s + f32(ns[0]);
  for (let i = 0; i < 2; i++) {
    a = a * 2. + xs[i] + gw[i] + rows[i].fs[0] * 2. + rows[i].fs[1] + vs[i].x + vs[i].y;
    a = a + ls[i].v.x + ls[i].v.y * 2. + ls[i].q.w * 3. + ls[i].q.k[0] * 4. + ls[i].q.k[1];
    a = a + (ls[i].o ?? 0.);
    for (let j = 0; j < 2; j++) {
      a = a + rows[i].ps[j].v.x + rows[i].ps[j].v.y * 2. + rows[i].ps[j].q.w + rows[i].ps[j].q.k[j];
      a = a + (rows[i].ps[j].o ?? 0.);
    }
  }
  return a;
}
export function ${name}_runs(): f32 { ${name}(); return n; }
`;

export const programOf = (bodies: readonly string[]): string =>
  DECLARATIONS + bodies.map((body, i) => functionOf(`form${String(i)}`, body)).join('');

export function generated(seed: number, count: number): string[] {
  let state = seed;
  const random = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
  let names = 0;

  const index = (depth: number): string => {
    if (depth <= 0) return pick(['h() ?? 1', 'u() ?? 1', '0', 'c()']);
    return pick([
      () => pick(['h() ?? 1', 'u() ?? 1', 'u() ?? 0', 'h() ?? 0']),
      () => pick(['h() ?? 1', 'u() ?? 1', 'u() ?? 0', 'h() ?? 0']),
      () => pick(['h() ?? c()', 'u() ?? c()', 'u() ?? (h() ?? 1)']),
      () => `b() ? (${index(depth - 1)}) : ${pick(['0', '1', 'c()'])}`,
      () => `idx(${index(depth - 1)}, ${index(depth - 1)})`,
      () => `ns[${index(depth - 1)}]`,
    ])();
  };
  const object = (d: number): string =>
    pick([`ls[${index(d)}]`, `ls[${index(d)}]`, `rows[${index(d)}].ps[${index(d - 1)}]`]);
  const place = (d: number): string =>
    pick([
      () => `${object(d)}.v.x`,
      () => `${object(d)}.v[${index(d - 1)}]`,
      () => `${object(d)}.q.w`,
      () => `${object(d)}.q.k[${index(d - 1)}]`,
      () => `xs[${index(d)}]`,
      () => `gw[${index(d)}]`,
      () => `rows[${index(d)}].fs[${index(d - 1)}]`,
      () => `vs[${index(d)}].y`,
    ])();
  const value = (d: number): string => {
    if (d <= 0) return pick(['1.', '(e() ?? 2.)', '(w() ?? 2.)', 'n']);
    return pick([
      () => place(d),
      () => place(d),
      () => `${object(d)}.g`,
      () => `${object(d)}.m`,
      () => `${object(d)}.bump()`,
      () => `${object(d)}.add(${value(d - 1)})`,
      () => `${object(d)}.at(${index(d - 1)})`,
      () => `rd(${object(d)})`,
      () => `wr(${object(d)})`,
      () => `add(${value(d - 1)}, ${value(d - 1)})`,
      () => `dflt(${value(d - 1)})`,
      () => `(${value(d - 1)} + ${value(d - 1)})`,
      () => `(op()?.v.x ?? ${value(d - 1)})`,
      () => `(op()?.q.k[${index(d - 1)}] ?? 1.)`,
      () => `(op()?.q.w ?? ${place(d - 1)})`,
      () => `(${object(d)}.o ?? ${value(d - 1)})`,
      () => `(b() ? ${value(d - 1)} : ${value(d - 1)})`,
      () => `Math.max(${value(d - 1)}, ${value(d - 1)})`,
      () => `(-${place(d)})`,
      () => `(${object(d)}.v.x > 2. && ${object(d)}.q.w > 1. ? 1. : 2.)`,
      () => `f32(${index(d)})`,
      () => `call(() => ${pick(['n', '1.', 'add(n, 2.)'])})`,
    ])();
  };
  const test = (d: number): string =>
    pick([
      () => `${value(d)} > 2.`,
      () => `b() && ${place(d)} > 1.`,
      () => `!on || ${place(d)} > 3.`,
      () => `(${index(d)}) === 0`,
    ])();
  const simple = (d: number): string =>
    pick([
      () => `${place(d)} = ${value(d - 1)};`,
      () => `${object(d)}.g = ${value(d - 1)};`,
      () => `${place(d)} ${pick(['+=', '-=', '*='])} ${value(d - 1)};`,
      () => `${place(d)}${pick(['++', '--'])};`,
      () => `const z${String(++names)} = ${value(d)}; r += z${String(names)};`,
      () => `r += ${value(d)};`,
      () => `${object(d)}.v = vec2(${value(d - 1)}, 1.);`,
      () => `${object(d)}.v.xy = vec2(${value(d - 1)}, ${value(d - 1)});`,
      () => `${object(d)}.v.yx = vec2(${value(d - 1)}, 6.);`,
      () => `${object(d)}.bump();`,
      () => `${object(d)}.hit(${value(d - 1)});`,
      () => `${object(d)}.o = ${value(d - 1)};`,
      () => `${object(d)}.o ??= ${value(d - 1)};`,
      () => `{ const p = ${object(d)}; r += p.v.x; }`,
      () => `{ const { w: ww } = ${object(d)}.q; r += ww; }`,
      () => `{ const [a1, b1] = ${object(d)}.q.k; r += a1 * b1; }`,
      () => `[xs[${index(d)}], ${place(d - 1)}] = [${value(d - 1)}, 5.];`,
      () => `${object(d)} = new P(${value(d - 1)});`,
      () =>
        `switch (idx(${index(d)}, 1)) { case 0: r += ${value(d - 1)}; break; default: r += 9.; }`,
    ])();
  const statement = (d: number): string =>
    pick([
      () => simple(d),
      () => simple(d),
      () => simple(d),
      () => `if (${test(d)}) { ${simple(d - 1)} } else { ${simple(d - 1)} }`,
      () => `if (${test(d)}) { ${simple(d - 1)} } else if (${test(d - 1)}) { ${simple(d - 1)} }`,
      () => `for (let i = 0; i < 2; i++) { ${simple(d)} }`,
    ])();
  return Array.from({ length: count }, () => statement(1 + Math.floor(random() * 1.4)));
}
