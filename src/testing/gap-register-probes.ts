export interface GapProbeSpec {
  readonly id: string;
  readonly decls?: string;
  readonly body: string;
}

export function probeSource(spec: GapProbeSpec): string {
  return `"use typeshade";
class S { w: f32; h: f32; }
declare const s: uniform<S>;
declare const a: uniform<array<vec4, 3>>;
${spec.decls ?? ''}
@fragment export function fs(): location<0, vec4> {
  ${spec.body}
  return vec4(0.);
}
`;
}

const interpolateProbe = (aliases: string): string =>
  `${aliases}\nclass IV { pos: builtin<"position">; id: location<0, f32, { interpolate: Mode }>; }\n` +
  '@vertex export function iv(): IV { return new IV(); }';

const blendProbe = (aliases: string): string =>
  `${aliases}\nclass BP { a: location<0, vec4, { blend_src: Slot }>; b: location<0, vec4, { blend_src: 1 }>; }\n` +
  '@fragment export function bp(): BP { return new BP(); }';

const optionsObjectProbe = (decls: string, options: string): string =>
  `${decls}\n@fragment export function op(): location<0, vec4, ${options}> { return vec4(1.); }`;

export const GAP_PROBES: readonly GapProbeSpec[] = [
  { id: 'ACCEPT-struct', body: 'const x = s.w + a[0].x;' },
  {
    id: 'ACCEPT-function',
    decls: 'function f(x: f32): f32 { return x * 2.; }',
    body: 'const x = f(1.);',
  },
  { id: 'ACCEPT-for', body: 'let t = 0.; for (let i = 0; i < 3; i++) { t += a[i].x; }' },
  {
    id: 'ACCEPT-switch',
    body: 'const k: i32 = 1; let t = 0.; switch (k) { case 1: t = 1.; break; default: t = 2.; }',
  },
  {
    id: 'ACCEPT-generic',
    decls: 'function id<T>(x: T): T { return x; }',
    body: 'const x = id(1.);',
  },
  {
    id: 'G-01',
    decls: 'function f(p: { w: f32, h: f32 }): f32 { return p.w; }',
    body: 'const x = f({ w: 1., h: 2. });',
  },
  {
    id: 'G-45',
    decls: 'declare const st: storage<S>;\ndeclare const sa: storage<{ a: f32, b: vec2 }>;',
    body: 'const x = st.w + sa.a;',
  },
  {
    id: 'G-44',
    decls:
      'type A = { x: f32 };\ntype B = { x: f32 };\ndeclare const b: uniform<B>;\nfunction f(p: A): f32 { return p.x; }',
    body: 'const r = f(b);',
  },
  { id: 'G-02', decls: 'type A = S & { y: f32 }; function f(p: A): f32 { return p.y; }', body: '' },
  { id: 'G-03', decls: 'function f(p: Readonly<S>): f32 { return p.w; }', body: 'const x = f(s);' },
  {
    id: 'G-04',
    decls: 'type M = { [K in "x" | "y"]: f32 }; function f(p: M): f32 { return p.x; }',
    body: '',
  },
  { id: 'G-05', decls: 'function f(p: readonly [f32, f32]): f32 { return p[0]; }', body: '' },
  {
    id: 'G-06',
    decls: 'interface Box<T> { v: T }\nfunction f(b: Box<f32>): f32 { return b.v; }',
    body: '',
  },
  { id: 'G-07', decls: 'function f(p: typeof s): f32 { return p.w; }', body: 'const x = f(s);' },
  { id: 'G-08', body: 'const C = { a: 1., b: 2. }; const x = C.a;' },
  { id: 'G-09', body: 'const C = { ["w"]: 1. };' },
  { id: 'G-10', body: 'const x = s["w"];' },
  { id: 'G-11', body: 'const o = Object.freeze(s); const x = o.w;' },
  { id: 'G-12', decls: 'function f({ w, h }: S): f32 { return w + h; }', body: 'const x = f(s);' },
  {
    id: 'G-76',
    decls: 'function f({ w }: S = { w: 1., h: 2. }): f32 { return w; }',
    body: 'const x = f();',
  },
  { id: 'G-13', body: 'const { w, h = 5. } = s;' },
  { id: 'G-14', body: 'const [x, ...r] = a;' },
  { id: 'G-15', decls: 'function f(...xs: f32[]): f32 { return xs[0]; }', body: '' },
  {
    id: 'G-16',
    decls: 'function g(p: f32, q: f32 = p * 2.): f32 { return q; }',
    body: 'const x = g(1.);',
  },
  { id: 'G-47', body: 'const l = array<f32, 70000>(); const x = l[0];' },
  { id: 'G-17', body: 'const l: f32[] = [1., 2., 3.]; const x = l[0];' },
  { id: 'G-18', body: 'const l = a.filter((v) => v > 0.);' },
  { id: 'G-19', decls: 'function g(l: f32[]): f32 { return l[0]; }', body: '' },
  { id: 'G-20', body: 'const m: array<array<f32, 2>, 2> = [[1., 2.], [3., 4.]];' },
  { id: 'G-21', body: 'let t = 0.; for (const v of [1., 2.]) { t += v; }' },
  { id: 'G-22', body: 'const b = [...a, 3.];' },
  { id: 'G-23', body: 'a.length = 2;' },
  { id: 'G-24', body: 'const m = new Map<i32, f32>();' },
  {
    id: 'G-25',
    body: 'outer: for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { if (j == 1) continue outer; } }',
  },
  { id: 'G-26', body: 'let i = 0; do { i++; } while (i < 3);' },
  {
    id: 'G-27',
    body: 'const k: i32 = 1; let t = 0.; switch (k) { case 1: t = 1.; case 2: t += 2.; break; default: t = 3.; }',
  },
  { id: 'G-28', body: 'let q = 2.; q **= 3.;' },
  { id: 'G-29', body: 'let t = 0.; for (const k in s) { t += 1.; }' },
  {
    id: 'G-30',
    decls: 'class A { v: f32 = 1.; f(): f32 { return this.v; } }',
    body: 'const o: A | undefined = new A(); const x = o?.f();',
  },
  { id: 'G-31', decls: 'class A { constructor() { } }', body: 'new A();' },
  {
    id: 'G-32',
    decls: 'function mk(k: f32) { return (x: f32): f32 => x * k; }',
    body: 'const g = mk(2.); const x = g(1.);',
  },
  {
    id: 'G-33',
    decls: 'interface I { f(): f32 }\nfunction h(i: I): f32 { return i.f(); }',
    body: 'const o = { f(): f32 { return 1.; } }; const x = h(o);',
  },
  { id: 'G-34', decls: 'const A = class { w: f32; };', body: '' },
  {
    id: 'G-35',
    decls: 'class A { v: f32 = 1.; id<T>(x: T): T { return x; } }',
    body: 'const o = new A(); const x = o.id(1.);',
  },
  { id: 'G-36', body: 'const x = Math.max(1., 2., 3.);' },
  { id: 'G-37', body: 'const x = Infinity;' },
  { id: 'G-38', body: 'const x = Number(1.);' },
  { id: 'G-39', body: 'const x = Array.isArray(a);' },
  { id: 'G-40', decls: 'enum E { A = "a" }', body: '' },
  { id: 'G-41', body: 'const x = Math.random();' },
  {
    id: 'G-42',
    decls: 'function dbl<T extends f32 | vec2>(x: T): T { return x * 2.; }',
    body: 'const x = dbl(1.);',
  },
  {
    id: 'B-1',
    decls: 'function mk(k: f32) { return (x: f32): f32 => x * k; }',
    body: 'const g = mk(2.);',
  },
  {
    id: 'B-2',
    decls:
      'class B1 { v: f32 = 1.; f(): f32 { return this.v; } }\nclass D1 extends B1 { f(): f32 { return 2.; } }',
    body: 'const d: B1 = new D1(); const x = d.f();',
  },
  {
    id: 'B-6',
    decls:
      'class B6 { v: f32 = 1.; bump(): void { this.v = this.v + 1.; } }\nclass D6 extends B6 { bump(): void { this.v = this.v + 2.; } }',
    body: 'const x = new D6(); const d: B6 = x; d.bump();',
  },
  {
    id: 'B-7',
    decls:
      'class B7 { v: f32 = 1.; f(): f32 { return this.v; } }\nclass D7 extends B7 { f(): f32 { return 2.; } }',
    body: 'const d: B7 = new D7(); const e = d as D7;',
  },
  { id: 'B-3', decls: 'type N = f32 | i32;\nfunction g(n: N): f32 { return 1.; }', body: '' },
  {
    id: 'B-8',
    decls: 'function g(n: f32 | i32): f32 { return n + 1.; }',
    body: '',
  },
  { id: 'B-4', decls: 'function f(x: number): number { return x; }', body: '' },
  { id: 'B-5', decls: '@entity class E { v: f32; }', body: '' },
  { id: 'A-1', body: 'const t = "abc";' },
  { id: 'A-2', body: 'try { } catch (e) { }' },
  { id: 'A-3', body: 'const t = typeof s;' },
  { id: 'A-4', decls: 'function g(p: [f32, vec3]): f32 { return p[0]; }', body: '' },
  { id: 'A-5', decls: 'function g(r: Record<string, f32>): f32 { return r["a"]; }', body: '' },
  {
    id: 'A-6',
    decls: 'function r(x: f32) { return x > 0. ? r(x - 1.) : 0.; }',
    body: 'const x = r(2.);',
  },
  { id: 'A-8', body: 'const t = 1n;' },
  { id: 'A-9', body: 'const t = Date.now();' },
  { id: 'A-10', body: 'const l = [1., , 3.];' },
  {
    id: 'G-48',
    decls:
      'type Cond = true extends true ? true : false;\n@vertex export function vs(): builtin<"position", { invariant: Cond }> { return vec4(0., 0., 0., 1.); }',
    body: '',
  },
  {
    id: 'A-11',
    decls:
      '@vertex export function vs(): builtin<"position", { invariant: boolean }> { return vec4(0., 0., 0., 1.); }',
    body: '',
  },
  ...[
    ['G-49', 'type K = { v: "flat" };\ntype Mode = K["v"];'],
    ['G-50', 'type Mode = true extends true ? "flat" : "linear";'],
    ['G-51', 'const K = "flat";\ntype Mode = typeof K;'],
    ['G-52', 'enum E { F = "flat" }\ntype Mode = E.F;'],
    ['G-62', 'type Mode = "flat" & string;'],
    ['G-64', 'type Id<T> = T;\ntype Mode = Id<"flat">;'],
  ].map(([id, aliases]) => ({ id: id!, decls: interpolateProbe(aliases!), body: '' })),
  ...[
    ['G-53', 'type K = { v: 0 };\ntype Slot = K["v"];'],
    ['G-54', 'type Slot = true extends true ? 0 : 1;'],
    ['G-55', 'const K = 0;\ntype Slot = typeof K;'],
    ['G-56', 'enum E { Z = 0 }\ntype Slot = E.Z;'],
    ['G-63', 'type Slot = 0 & number;'],
    ['G-65', 'type Id<T> = T;\ntype Slot = Id<0>;'],
  ].map(([id, aliases]) => ({ id: id!, decls: blendProbe(aliases!), body: '' })),
  ...[
    ['G-57', 'type O = { interpolate: "flat" };', 'Readonly<O>'],
    ['G-58', 'type O = { interpolate: "flat" };', 'Partial<O>'],
    ['G-59', 'type K = { v: { interpolate: "flat" } };\ntype O = K["v"];', 'O'],
    ['G-60', 'class O { interpolate: "flat"; f(): void { } }', 'O'],
    ['G-61', 'type G<T> = T;', '{ invariant: G<true> }'],
  ].map(([id, decls, options]) => ({
    id: id!,
    decls: optionsObjectProbe(decls!, options!),
    body: '',
  })),
  { id: 'A-12', decls: blendProbe('type Slot = 0 | 1;'), body: '' },
  { id: 'A-13', decls: interpolateProbe('type Mode = "flat" | "linear";'), body: '' },
  { id: 'G-66', decls: 'function f(m: mat2x3<f64>): f64 { return m[0].x; }', body: '' },
  { id: 'G-67', decls: 'const k: override<f64> = 0.5;', body: 'const x = f32(k);' },
  { id: 'G-68', body: 'const x = f32(subgroupAdd(f64(s.w)));' },
  {
    id: 'G-69',
    decls:
      'export function mk(n: u32): array<f64> {\n  const out = new Array(n).fill(f64(0.5));\n' +
      '  for (let i = 0; i < n; i++) { out[i] = f64(i); }\n  return out;\n}',
    body: '',
  },
  {
    id: 'G-70',
    decls:
      'class V { pos: builtin<"position">; d: location<0, f64, { interpolate: "flat" }>; }\n' +
      '@vertex export function v(): V { return new V(); }',
    body: '',
  },
  {
    id: 'G-71',
    decls:
      '@vertex export function v(p: location<0, vec3f64>): builtin<"position"> { return vec4(vec3(p), 1.); }',
    body: '',
  },
  { id: 'G-72', decls: 'const K: f64 = f64(1.) / f64(0.);', body: 'const x = f32(K);' },
  {
    id: 'A-14',
    decls:
      'enum E { A, B }\n@vertex export function vs(): builtin<"position", { invariant: E.A }> { return vec4(0., 0., 0., 1.); }',
    body: '',
  },
];
