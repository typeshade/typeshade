// Verifies: Rule 8.10, Rule 2.1, Rule 6.10, Rule 8.13, Rule 8.16 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { startDebugSession } from '../../debug/session.js';
import { compileModule } from '../../core/oracle.js';
import { fnWrites } from '../../core/passes/effects.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { stageOf } from '../../core/ir/index.js';
import { uninlined } from '../../core/testing/keep-helpers.js';

const RAY = `"use typeshade";
class Ray {
  origin: vec3;
  dir: vec3;
  hits: u32 = 0;
  constructor(origin: vec3, dir: vec3) {
    this.origin = origin;
    this.dir = normalize(dir);
  }
  at(t: f32): vec3 {
    return this.origin + this.dir * t;
  }
  farther(t: f32): Ray {
    return new Ray(this.at(t), this.dir);
  }
  static up(): vec3 {
    return vec3(0., 1., 0.);
  }
}
class P { a: f32; b: vec2; }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const r = new Ray(vec3(uv, 0.), vec3(0., 0., 2.));
  const q = r.farther(1.);
  const p = new P();
  return vec4(q.at(1.) + Ray.up() + vec3(p.a), f32(r.hits));
}
`;

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const bothHalves = (src: string): string[] => {
  const errors = errorsOf(src);
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', src);
  const editor = service
    .getDiagnostics('a.ts')
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.code} ${d.message}`);
  expect(editor.sort(), `the editor, for\n${src}`).toEqual([...errors].sort());
  return errors;
};

const TAIL = `
@fragment export function fs(): vec4 { return vec4(1.) }
`;

describe('class members: what each one lowers to', () => {
  it('a method takes the struct first, a static function nothing, the constructor returns it', () => {
    const r = uninlined(() => compile(RAY));
    expect(r.diagnostics).toEqual([]);
    const w = emitModuleAt(r.module, 'O1');
    expect(w).toContain(
      'fn Ray_at(self_: ptr<function, Ray>, t: f32) -> vec3<f32> {\n  return ((*self_).origin + ((*self_).dir * t));\n}',
    );
    expect(w).toContain('fn Ray_up() -> vec3<f32> {');
    expect(w).toContain(
      'fn Ray_new_into(_dst: ptr<function, Ray>, origin: vec3<f32>, dir: vec3<f32>) {\n  let _cse0 = vec3<f32>(0.0, 0.0, 0.0);\n  (*_dst) = Ray(_cse0, _cse0, 0u);\n  (*_dst).hits = 0u;\n  (*_dst).origin = origin;\n  (*_dst).dir = normalize(dir);\n}',
    );
    expect(w).not.toContain('fn Ray_new(');
    expect(w).toContain('Ray_new_into(_dst, Ray_at(self_, t), (*self_).dir);');
    expect(w).toContain(
      'var r: Ray;\n  Ray_new_into(&r, vec3<f32>(uv, 0.0), vec3<f32>(0.0, 0.0, 2.0));',
    );
    expect(w).toContain('var q: Ray;\n  Ray_farther_into(&q, &r, 1.0);');
    expect(w).toContain('Ray_at(&q, 1.0) + Ray_up()');
    expect(w).toContain(
      'fn P_new_into(_dst: ptr<function, P>) {\n  (*_dst) = P(0.0, vec2<f32>(0.0, 0.0));\n}',
    );
    const g = emitGlslModule({
      ...r.module,
      funcs: r.module.funcs.filter((f) => stageOf(f) === undefined),
    });
    expect(g).toContain('vec3 Ray_at(Ray self_, float t) {');
    expect(g).toContain(
      'Ray Ray_new(vec3 origin, vec3 dir) {\n  return Ray(origin, normalize(dir), 0u);\n}',
    );
    expect(g).toContain('P P_new() {\n  return P(0.0, vec2(0.0, 0.0));\n}');
    expect(r.glsl!.fragment).toContain('fs_r = Ray_new(vec3(uv, 0.0), vec3(0.0, 0.0, 2.0));');
  });

  it('the oracle, the codegen and the debugger agree on the ray', () => {
    const r = compile(RAY);
    const expected = [0.5, 1.25, 2, 0];
    expect(r.eval('fs', [[0.5, 0.25]])).toEqual(expected);
    expect(compileModuleJs(r.module).fns['fs']!([0.5, 0.25])).toEqual(expected);
    const s = startDebugSession(r.module, 'fs', [[0.5, 0.25]]);
    s.continue();
    expect(s.done).toBe(true);
    expect(s.result).toEqual(expected);
  });

  it('the zero struct reaches every field kind, and a matrix falls back to the bare var', () => {
    const r = compile(`"use typeshade";
class Q { a: f32; b: vec2u; ok: bool; xs: array<i32, 2>; }
class P { a: f32; q: Q; n: u32 = 3; }
class M { m: mat4; }
@fragment export function fs(): vec4 {
  const p = new P();
  const q = new Q();
  const m = new M();
  return vec4(p.a + f32(p.n) + f32(q.xs[1]) + f32(p.q.b.y), 0., 0., 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    const w = emitModuleAt(r.module, 'O1');
    expect(w).toContain('(*_dst) = Q(0.0, vec2<u32>(0u, 0u), false, array<i32, 2>(0, 0));');
    expect(w).toContain(
      '(*_dst) = P(0.0, Q(0.0, vec2<u32>(0u, 0u), false, array<i32, 2>(0, 0)), 0u);\n  (*_dst).n = 3u;',
    );
    expect(w).toContain('fn M_new() -> M {\n  var self_: M;\n  return self_;\n}');
    expect(
      emitGlslModule({
        ...r.module,
        funcs: r.module.funcs.filter((f) => stageOf(f) === undefined),
      }),
    ).toContain('Q Q_new() {\n  return Q(0.0, uvec2(0u, 0u), false, int[2](0, 0));\n}');
    expect(r.eval('fs', [])).toEqual([3, 0, 0, 1]);
  });

  it('a constructor may return early and call a method; both returns hand back self', () => {
    const r = compile(`"use typeshade";
class C {
  x: f32;
  constructor(a: f32) {
    if (a > 1.) {
      this.x = this.twice(a);
      return;
    }
    this.x = a;
  }
  twice(a: f32): f32 { return a * 2.; }
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(new C(uv.x).x, 0., 0., 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('struct C {');
    expect(r.wgsl!.match(/ret = \w*self_;/g)).toHaveLength(2);
    expect(r.eval('fs', [[3, 0]])).toEqual([6, 0, 0, 1]);
    expect(r.eval('fs', [[0.5, 0]])).toEqual([0.5, 0, 0, 1]);
  });

  it('records a method for the editor under its class name, without self_', () => {
    const r = compileTsSource(RAY);
    const at = r.symbols.find((s) => s.name === 'Ray.at');
    expect(at?.kind).toBe('function');
    expect(at?.params?.map((p) => p.name)).toEqual(['t']);
    expect(r.symbols.find((s) => s.name === 'Ray.up')?.params).toEqual([]);
  });

  it('access modifiers are accepted and mean nothing to the shader', () => {
    const r = compile(`"use typeshade";
class C {
  private x: f32;
  readonly y: f32 = 2.;
  public constructor(x: f32) { this.x = x; }
  protected inner(): f32 { return this.x; }
  public sum(): f32 { return this.inner() + this.y; }
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(new C(uv.x).sum(), 0., 0., 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.eval('fs', [[1, 0]])).toEqual([3, 0, 0, 1]);
  });

  it('a member is looked up on its receiver, whatever an array method or the IR calls it', () => {
    const r = compile(`"use typeshade";
class Ray {
  origin: f32 = 1.;
  reverse: f32 = 2.;
  get join(): f32 { return this.origin + this.reverse; }
  swizzle(k: f32): f32 { return this.reverse * k; }
}
interface Tile { map: f32; find: f32 }
@fragment export function fs(): vec4 {
  const r = new Ray();
  const t: Tile = { map: 4., find: 5. };
  return vec4(r.reverse, r.join, r.swizzle(3.), t.map + t.find);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('return vec4<f32>(2.0, 3.0, 6.0, 9.0);');
    expect(r.eval('fs', [])).toEqual([2, 3, 6, 9]);
  });
});

describe('class members: what is refused, and what the fix is', () => {
  const C = (body: string) => `"use typeshade"\nclass C {\n  x: f32\n${body}\n}${TAIL}`;
  const only = (src: string) => {
    const errors = errorsOf(src);
    expect(errors, src).toHaveLength(1);
    return errors[0]!;
  };
  const M = TS_CODES.CLASS_MEMBER;

  it('a body called through super writes the object of the body that called it', () => {
    const r = compile(`"use typeshade"
class A {
  x: f32 = 1.
  bump(): void { this.x = this.x + 1. }
}
class B extends A {
  bump(): void {
    super.bump()
    this.x = this.x * 2.
  }
}
export function run(): f32 { let b = new B(); b.bump(); return b.x }${TAIL}`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain(
      'fn B_super_A_bump(self_: ptr<function, B>) {\n  (*self_).x = ((*self_).x + 1.0);\n}',
    );
    expect(r.wgsl).toContain(
      'fn B_bump(self_: ptr<function, B>) {\n  B_super_A_bump(self_);\n  (*self_).x = ((*self_).x * 2.0);\n}',
    );
    expect(r.eval('run', [])).toBe(4);
  });

  it('this in a static function and at the top level', () => {
    expect(only(C('  static f(): f32 { return this.x }'))).toBe(
      `${M} In a static member, "this" is the class "C", and "x" is a field of each C value, not of the class. Take the value as a parameter, or make the member an instance method.`,
    );
    expect(only(C('  static f(): C { return this }'))).toBe(
      `${M} In a static member, "this" is the class "C", which is not a value. Name one of its statics through it, "this.K" or "this.f()".`,
    );
    expect(only(`"use typeshade"\nfunction f(): f32 { return this.x }${TAIL}`)).toBe(
      `${M} "this" names a method's object; a static function and a top-level function have none.`,
    );
  });

  it('member shapes with no shader form', () => {
    expect(only(C('  static { }'))).toBe(
      `${M} A static block runs when the class is defined, and a shader has no such moment. Give each static field its value where it is declared.`,
    );
    expect(errorsOf(C('  f = (): f32 => 1.'))).toEqual([]);
    expect(errorsOf(C('  static f = (): f32 => 1.'))).toEqual([]);
    expect(only(C('  static f = (): f32 => 1.; static g(): void { C.f = C.f; }'))).toBe(
      `${M} Static field "C.f" holds a function and the program writes it, so it is a variable of the module, and a module variable that holds a function is not supported yet.`,
    );
    expect(only(C('  constructor() { this.x = 1. }\n  constructor(a: f32) { this.x = a }'))).toBe(
      `${M} "C" declares two constructors; a shader function has one body.`,
    );
    expect(only(C('  f(): f32 { return 1. }\n  f(a: f32): f32 { return a }'))).toBe(
      `${M} "C.f" has two bodies; a method has one body, with overload signatures above it for each shape it takes.`,
    );
    expect(only(C('  @fragment\n  f(): vec4 { return vec4(1.) }'))).toBe(
      `${M} A decorator has no place on "C.f"; an entry is a function declaration with a stage attribute, "@vertex export function vs(…) { … }".`,
    );
  });

  it('two bodies for one method, said once, of the class as it is written', () => {
    const twice = (cls: string, m: string): string =>
      `${M} "${cls}.${m}" has two bodies; a method has one body, with overload signatures above it for each shape it takes.`;
    const r = compile(
      C('  f(): f32\n  f(a: f32): f32\n  f(a: f32 = 2.): f32 { return a * this.x }').replace(
        TAIL,
        `\nexport function run(): f32 { const c: C = { x: 3. }; return c.f() + c.f(1.) }${TAIL}`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.eval('run', [])).toBe(9);
    expect(bothHalves(C('  f(): f32 { return 1. }\n  f = (): f32 => 2.'))).toEqual([
      twice('C', 'f'),
    ]);
    expect(bothHalves(C('  f(): f32 { return 1. }\n  f(): f32 { return 2. }'))).toEqual([
      twice('C', 'f'),
    ]);
    expect(
      bothHalves(C('  constructor() { this.x = 1. }\n  constructor(a: f32) { this.x = a }')),
    ).toEqual([`${M} "C" declares two constructors; a shader function has one body.`]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { x: T; m(): f32 { return 1. } m(): f32 { return 2. } }
function g(a: P<f32>, b: P<vec2>): f32 { return a.m() + b.m() }${TAIL}`),
    ).toEqual([twice('P', 'm')]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { x: T; get g(): f32 { return 1. } get g(): f32 { return 2. } }
function g(a: P<f32>, b: P<vec2>): f32 { return a.g + b.g }${TAIL}`),
    ).toEqual([`${M} "P.g" has two getters; an accessor has one body.`]);
    expect(
      bothHalves(
        `"use typeshade"\nnamespace N { export class C { x: f32; m(): f32 { return 1. } m(): f32 { return 2. } } }${TAIL}`,
      ),
    ).toEqual([twice('C', 'm')]);
    expect(
      bothHalves(`"use typeshade"
class S { m(): f32 { return 1. } m(): f32 { return 2. } }${TAIL}`),
    ).toEqual([twice('S', 'm')]);
    expect(
      bothHalves(`"use typeshade"
class U { static f(): f32 { return 1. } static f(): f32 { return 2. } }
export function g(): f32 { return U.f() }${TAIL}`),
    ).toEqual([twice('U', 'f')]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { x: T; m(): f32 { return 1. } m(): f32 { return 2. } }${TAIL}`),
    ).toEqual([twice('P', 'm')]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { x: T; constructor(a: T) { this.x = a } constructor(a: T, b: T) { this.x = b } }
function g(a: P<f32>, b: P<vec2>): f32 { return a.x + b.x.x }${TAIL}`),
    ).toEqual([`${M} "P" declares two constructors; a shader function has one body.`]);
    const tinted = (body: string): string => `"use typeshade"
class Disc { r: f32 }
function Tinted<TBase extends AnyClass>(Base: TBase) {
  return class extends Base { tint: vec3; ${body} }
}
class TD extends Tinted(Disc) { s: f32 }
class TR extends Tinted(Disc) { w: f32 }
export function g(t: TD, u: TR): f32 { return t.lit() + u.lit() }${TAIL}`;
    expect(bothHalves(tinted('lit(): f32 { return 1. } lit(): f32 { return 2. }'))).toEqual([
      twice('Tinted(…)', 'lit'),
    ]);
    const overridden = (body: string): string => `"use typeshade"
class Disc { r: f32 }
function Tinted<TBase extends AnyClass>(Base: TBase) {
  return class extends Base { tint: vec3; ${body} }
}
class TD extends Tinted(Disc) { s: f32; lit(): f32 { return 3. } }
export function g(t: TD): f32 { return t.lit() }${TAIL}`;
    expect(bothHalves(overridden('lit(): f32 { return 1. } lit(): f32 { return 2. }'))).toEqual([
      twice('Tinted(…)', 'lit'),
    ]);
    expect(
      bothHalves(`"use typeshade"
function Tinted<TBase extends AnyClass>(Base: TBase) {
  return class extends Base { tint: vec3; lit(): f32 { return 1. } lit(): f32 { return 2. } }
}${TAIL}`),
    ).toEqual([twice('Tinted(…)', 'lit')]);
    const ctors =
      'constructor() { super(); this.tint = vec3(1.) } constructor(a: f32) { super(); this.tint = vec3(a) }';
    expect(
      errorsOf(`"use typeshade"
class Disc { r: f32 }
function Tinted<TBase extends AnyClass>(Base: TBase) {
  return class extends Base { tint: vec3; ${ctors} }
}
class TD extends Tinted(Disc) { s: f32 }
class TR extends Tinted(Disc) { w: f32 }
export function g(): f32 { const t = new TD(); const u = new TR(); return t.tint.x + u.tint.x }${TAIL}`),
    ).toEqual([`${M} "Tinted(…)" declares two constructors; a shader function has one body.`]);
  });

  it('two members that would be emitted under one name, said in the words they are written in', () => {
    const one = (a: string, b: string): string =>
      `${M} ${a} and ${b} would be emitted under one name. Rename one of them.`;
    expect(bothHalves(C('  f(): f32 { return 1. }\n  static f(): f32 { return 2. }'))).toEqual([
      one('"C.f"', 'the static "C.f"'),
    ]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { x: T; f(): f32 { return 1. } static f(): f32 { return 2. } }
function g(a: P<f32>, b: P<vec2>): f32 { return 1. }${TAIL}`),
    ).toEqual([one('"P.f"', 'the static "P.f"')]);
    expect(
      bothHalves(
        `"use typeshade"\nnamespace N { export class C { x: f32; f(): f32 { return 1. } static f(): f32 { return 2. } } }${TAIL}`,
      ),
    ).toEqual([one('"C.f"', 'the static "C.f"')]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { v: T; #m(): T { return this.v } m(): T { return this.#m() } }
function g(a: P<f32>, b: P<vec2>): f32 { return a.m() + b.m().x }${TAIL}`),
    ).toEqual([one('"P.#m"', '"P.m"')]);
    expect(
      bothHalves(C('  get g(): f32 { return 1. }\n  static get g(): f32 { return 2. }')),
    ).toEqual([one('The getter "C.g"', 'the static getter "C.g"')]);
    expect(
      bothHalves(`"use typeshade"
class C { x: f32; f(): f32 { return 1. } static f(): f32 { return 2. } }
export function g(c: C): f32 { return c.f() + C.f() }${TAIL}`),
    ).toEqual([one('"C.f"', 'the static "C.f"')]);
    expect(
      bothHalves(`"use typeshade"
class C { x: f32; static m(): f32 { return 1. } m(): f32 { return 2. } }
class D extends C { y: f32 }
export function g(c: C, d: D): f32 { return c.m() + C.m() + d.m() + D.m() }${TAIL}`),
    ).toEqual([one('The static "C.m"', '"C.m"')]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { v: T; static m(): f32 { return 1. } m(): T { return this.v } }
export function g(a: P<f32>, b: P<vec2>): f32 { return a.m() + b.m().x + P.m() }${TAIL}`),
    ).toEqual([one('The static "P.m"', '"P.m"')]);
    expect(
      bothHalves(`"use typeshade"
class P<T> { v: T; m(): T { return this.v } static m(): f32 { return 1. } }
export function g(a: P<f32>): f32 { return a.m() + P.m() }${TAIL}`),
    ).toEqual([one('"P.m"', 'the static "P.m"')]);
  });

  it('a call on the wrong side, a member the class lacks, a field called', () => {
    const cls = `"use typeshade"\nclass C {\n  x: f32\n  f(): f32 { return this.x }\n  static s(): f32 { return 1. }\n}\n`;
    expect(only(`${cls}function g(): f32 { return C.f() }${TAIL}`)).toBe(
      `${M} "C.f" is a method; call it on a C value: v.f(...).`,
    );
    expect(only(`${cls}function g(c: C): f32 { return c.s() }${TAIL}`)).toBe(
      `${M} "C.s" is static; call it on the class: C.s(...).`,
    );
    expect(only(`${cls}function g(c: C): f32 { return c.nope() }${TAIL}`)).toBe(
      `${M} "C" has no method "nope".`,
    );
    expect(only(`${cls}function g(c: C): f32 { return c.x() }${TAIL}`)).toBe(
      `${M} "x" is a field of C, not a method.`,
    );
    expect(only(`${cls}function g(): f32 { return C.nope() }${TAIL}`)).toBe(
      `${M} "C" has no static function "nope".`,
    );
    expect(only(`${cls}function g(c: C, a: f32): f32 { return c.f(a) }${TAIL}`)).toBe(
      `${TS_CODES.ARITY_MISMATCH} "C.f" expects 0 argument(s), got 1.`,
    );
  });

  it('the emitted name clashes with a function the file declares', () => {
    expect(
      only(
        C('  f(): f32 { return this.x }').replace(
          TAIL,
          `\nfunction C_f(c: C): f32 { return c.x }${TAIL}`,
        ),
      ),
    ).toBe(
      `${TS_CODES.DUPLICATE_SYMBOL} "C_f" is both the function "C_f" and the emitted name of "C.f"; rename one of them.`,
    );
  });

  it('new on anything but a class the file declares', () => {
    expect(
      errorsOf(`"use typeshade"\nfunction g(): f32 { const d = new Date(); return 1. }${TAIL}`),
    ).toEqual([`${TS_CODES.UNKNOWN_NAME} Unknown identifier "Date".`]);
    expect(
      errorsOf(
        `"use typeshade"\nfunction h(): f32 { return 1. }\nfunction g(): f32 { const d = new h(); return 1. }${TAIL}`,
      ),
    ).toEqual([`${TS_CODES.CLASS_MEMBER} "h" is a function, which is called without "new": h().`]);
    expect(errorsOf(`"use typeshade"\nclass M { static f(): f32 { return 1. } }${TAIL}`)).toEqual(
      [],
    );
  });
});

describe('class members: a method that changes its object', () => {
  const PARTICLES = `"use typeshade";
declare const ps: storage<array<Particle>, "read_write">;
class Particle {
  pos: vec2;
  vel: vec2;
  age: u32 = 0;
  step(dt: f32): void {
    this.pos = this.pos + this.vel * dt;
    this.age++;
  }
  bounce(): void {
    if (this.pos.y < 0.) {
      this.vel.y = -this.vel.y;
    }
  }
  tick(dt: f32): void {
    this.step(dt);
    this.bounce();
  }
  speed(): f32 {
    return length(this.vel);
  }
}
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  ps[gid.x].tick(0.5);
  let p = new Particle();
  p.pos = ps[gid.x].pos;
  p.vel = ps[gid.x].vel;
  p.age = ps[gid.x].age;
  p.step(1.);
  ps[gid.x].vel = vec2(p.speed(), f32(p.age));
}
`;

  const RENDER_PARTICLES = `"use typeshade";
class Particle {
  pos: vec2;
  vel: vec2;
  age: u32 = 0;
  step(dt: f32): void {
    this.pos = this.pos + this.vel * dt;
    this.age++;
  }
}
@fragment export function fs(): vec4 {
  let p = new Particle();
  p.step(1.);
  return vec4(p.pos, f32(p.age), 1.);
}
`;

  it('takes its object by reference, and the call is a plain statement', () => {
    const r = uninlined(() => compile(PARTICLES));
    expect(r.diagnostics).toEqual([]);
    const w = r.wgsl!;
    expect(w).toContain(
      'fn Particle_step_storage(self_: ptr<storage, Particle, read_write>, dt: f32) {\n  (*self_).pos = ((*self_).pos + ((*self_).vel * dt));\n  (*self_).age += 1u;\n}',
    );
    expect(w).toContain(
      'fn Particle_step_function(self_: ptr<function, Particle>, dt: f32) {\n  (*self_).pos = ((*self_).pos + ((*self_).vel * dt));\n  (*self_).age += 1u;\n}',
    );
    expect(w).toContain(
      'fn Particle_tick(self_: ptr<storage, Particle, read_write>, dt: f32) {\n  Particle_step_storage(self_, dt);\n  Particle_bounce(self_);\n}',
    );
    expect(w).toContain('fn Particle_speed(self_: ptr<function, Particle>) -> f32 {');
    expect(w).toContain('  Particle_tick(&ps[gid.x], 0.5);');
    expect(w).toContain('  Particle_step_function(&p, 1.0);');
    expect(w).not.toContain('self_in');
  });

  it('GLSL ES 3.00 spells the same thing inout, with no pointer and one function', () => {
    const r = compile(RENDER_PARTICLES);
    expect(r.diagnostics).toEqual([]);
    const g = r.glsl!.fragment;
    expect(g).toContain('void Particle_step_fs_p(float dt) {');
    expect(g).toContain('  fs_p.pos = (fs_p.pos + (fs_p.vel * dt));');
    expect(g).toContain('  Particle_step_fs_p(1.0);');
    expect(g.match(/void Particle_step\w*\(/g)).toHaveLength(1);
    expect(g).not.toContain('&');
  });

  it('a write through a reference is a write in the effect table, named as the caller knows it', () => {
    const r = compile(PARTICLES);
    expect([...fnWrites(r.module).get('k')!]).toEqual(['ps']);
    expect([...fnWrites(r.module).get('Particle_step')!]).toEqual(['self_']);
    expect([...fnWrites(r.module).get('Particle_speed')!]).toEqual([]);
  });

  it('the oracle and the codegen agree on the particles', () => {
    const r = compile(PARTICLES);
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      const ps = [{ pos: [0, 1], vel: [1, -4], age: 0 }];
      cm.setBinding('ps', ps as unknown as CpuValue);
      cm.fns['k']!([0, 0, 0]);
      expect(ps, make.name).toEqual([{ pos: [0.5, -1], vel: [Math.sqrt(17), 2], age: 1 }]);
    }
  });

  it('a let local, a module variable and this inside a constructor are places', () => {
    const r = compile(`"use typeshade";
class C {
  x: f32;
  constructor(x: f32) {
    this.x = x;
    this.bump();
  }
  bump(): void {
    this.x = this.x + 1.;
  }
  twice(): f32 {
    return this.x * 2.;
  }
}
let acc: C = { x: 10. };
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let c = new C(uv.x);
  c.bump();
  acc.bump();
  return vec4(c.twice(), acc.x, 0., 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('  C_bump_function(_dst);\n}');
    expect(r.wgsl).toContain('  C_new_into(&c, uv.x);');
    expect(r.wgsl).toContain('  C_bump_function(&c);\n  C_bump_private(&acc);');
    expect(r.wgsl).toContain('fn C_bump_private(self_: ptr<private, C>) {');
    expect(r.eval('fs', [[1, 0]])).toEqual([6, 11, 0, 1]);
  });

  it('takes a second name and a parameter as the receiver; refuses a call in expression position', () => {
    const C = `"use typeshade"\nclass C {\n  x: f32\n  bump(): void { this.x = this.x + 1. }\n}\n`;
    const only = (src: string) => {
      const errors = errorsOf(src);
      expect(errors, src).toHaveLength(1);
      return errors[0]!;
    };
    const M = TS_CODES.CLASS_MEMBER;
    expect(
      errorsOf(`${C}function g(): f32 { const c: C = { x: 1. }\n  c.bump()\n  return c.x }${TAIL}`),
    ).toEqual([]);
    const alias = `${C}function g(): f32 { let a: C = { x: 1. }\n  const c = a\n  c.bump()\n  return a.x }${TAIL}`;
    expect(bothHalves(alias)).toEqual([]);
    expect(compile(alias).eval('g', [])).toBe(2);
    expect(bothHalves(`${C}function g(c: C): f32 { c.bump()\n  return c.x }${TAIL}`)).toEqual([]);
    expect(only(`${C}function g(c: vec3): f32 { c.x = 1.\n  return c.x }${TAIL}`)).toMatch(
      /parameter/,
    );
    expect(
      only(
        `${C}function g(): f32 { return 1. + new C().twice() }${TAIL}`.replace(
          'bump(): void { this.x = this.x + 1. }',
          'bump(): void { this.x = this.x + 1. }\n  twice(): f32 { this.x = this.x * 2.\n    return this.x }',
        ),
      ),
    ).toBe(
      `${M} "C.twice" changes its object, and this one is a value that is dropped; keep it in a let and call the method on that.`,
    );
    expect(errorsOf(`${C}function g(): f32 { new C().bump()\n  return 1. }${TAIL}`)).toEqual([]);
    expect(
      only(
        `${C}function g(): f32 { let c: C = { x: 1. }\n  const y = c.bump()\n  return c.x }${TAIL}`,
      ),
    ).toBe(`${M} "C.bump" changes its object and returns nothing; call it on its own line.`);
    expect(
      only(
        `"use typeshade"\nclass D {\n  x: f32\n  f(self_: f32): void { this.x = self_ }\n}${TAIL}`,
      ),
    ).toBe(
      `${M} "self_" is a name D.f gives its object in the emitted function; rename the parameter.`,
    );
    expect(
      errorsOf(
        `"use typeshade"\nclass D {\n  x: f32\n  f(self_in: f32): void { this.x = self_in }\n}${TAIL}`,
      ),
    ).toEqual([]);
  });

  const RANDOM = `"use typeshade";
class Random {
  seed: u32;
  gen(): f32 {
    this.seed = this.seed * 747796405 + 2891336453;
    return f32(this.seed >> 8) / 16777216.;
  }
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let rng = new Random();
  rng.seed = u32(uv.x * 1000.);
  const a = rng.gen();
  const b = rng.gen();
  return vec4(a, b, 0., 1.);
}
`;
  const step = (s: number): number => (Math.imul(s, 747796405) + 2891336453) >>> 0;

  it('may return a value: the draw a generator makes, with its state advanced', () => {
    const r = compile(RANDOM);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain(
      'fn Random_gen(self_: ptr<function, Random>) -> f32 {\n  (*self_).seed = (((*self_).seed * 747796405u) + 2891336453u);\n  return (f32(((*self_).seed >> 8u)) * 5.960464477539063e-8);\n}',
    );
    expect(r.wgsl).toContain('  let a = Random_gen(&rng);\n  let b = Random_gen(&rng);');
    const g = r.glsl!.fragment;
    expect(g).toContain('float Random_gen_fs_rng() {');
    expect(g).toContain('  float a = Random_gen_fs_rng();\n  float b = Random_gen_fs_rng();');
    const first = step(500);
    const draw = (s: number): number => (s >>> 8) / 16777216;
    const expected = [draw(first), draw(step(first)), 0, 1];
    expect(r.eval('fs', [[0.5, 0]])).toEqual(expected);
    expect(compileModuleJs(r.module).fns['fs']!([0.5, 0])).toEqual(expected);
    const s = startDebugSession(r.module, 'fs', [[0.5, 0]]);
    s.continue();
    expect(s.result).toEqual(expected);
  });

  it('one that returns a value takes the receivers a void one does, a parameter included', () => {
    const Gen = `"use typeshade"\nclass Gen {\n  s: u32\n  next(): u32 {\n    this.s = this.s + 1\n    return this.s\n  }\n}\n`;
    const only = (src: string) => {
      const errors = errorsOf(src);
      expect(errors, src).toHaveLength(1);
      return errors[0]!;
    };
    const M = TS_CODES.CLASS_MEMBER;
    const alias = `${Gen}function g(): u32 { let r0: Gen = { s: 1 }\n  const r = r0\n  return r.next() + r0.s }${TAIL}`;
    expect(bothHalves(alias)).toEqual([]);
    expect(compile(alias).eval('g', [])).toBe(4);
    expect(bothHalves(`${Gen}function g(r: Gen): u32 { return r.next() }${TAIL}`)).toEqual([]);
    expect(only(`${Gen}function g(): u32 { return 1 + new Gen().next() }${TAIL}`)).toBe(
      `${M} "Gen.next" changes its object, and this one is a value that is dropped; keep it in a let and call the method on that.`,
    );
    expect(errorsOf(`${Gen}function g(): u32 { return new Gen().next() }${TAIL}`)).toEqual([]);
    const r = compile(
      `${Gen}@fragment export function fs(): vec4 {\n  let r: Gen = { s: 1 }\n  r.next()\n  return vec4(f32(r.next()), 0., 0., 1.)\n}\n`,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('  Gen_next(&r);\n');
    expect(r.eval('fs', [])).toEqual([3, 0, 0, 1]);
  });
});
