// Verifies: Rule 6.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(source);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

describe('a getter of a contract is a branch on the tag (proposal 0166, D-3)', () => {
  it('reads a getter of two classes', () => {
    agrees(
      `"use typeshade";
interface S { get a(): f32 }
class G implements S { r: f32 = 3; get a(): f32 { return this.r * 2.; } }
class H implements S { get a(): f32 { return 7.; } }
function t(s: S): f32 { return s.a; }
@fragment export function fs(): vec4 { return vec4(t(new G()), t(new H()), 0., 1.); }`,
      [6, 7, 0, 1],
    );
  });
});

describe('a field satisfies a getter of a contract', () => {
  it('reads a field of one class and a getter of another', () => {
    agrees(
      `"use typeshade";
interface S { get a(): f32 }
class G implements S { a: f32 = 3; }
class H implements S { get a(): f32 { return 7.; } }
function t(s: S): f32 { return s.a; }
@fragment export function fs(): vec4 { return vec4(t(new G()), t(new H()), 0., 1.); }`,
      [3, 7, 0, 1],
    );
  });
  it('reads fields of every class', () => {
    agrees(
      `"use typeshade";
interface S { get a(): f32 }
class G implements S { a: f32 = 3; }
class H { a: f32 = 5; b: f32 = 1; }
function t(s: S): f32 { return s.a; }
@fragment export function fs(): vec4 { return vec4(t(new G()), t(new H()), 0., 1.); }`,
      [3, 5, 0, 1],
    );
  });
});

describe('a setter of a contract is called through the tag', () => {
  it('writes the field of one class and the setter of another', () => {
    agrees(
      `"use typeshade";
interface S { get a(): f32; set a(v: f32); }
class G implements S { a: f32 = 3; }
class H implements S { r: f32 = 4; get a(): f32 { return this.r; } set a(v: f32) { this.r = v * 2.; } }
function t(x: f32): f32 { let s: S = x > 0. ? new G() : new H(); s.a = 5.; return s.a; }
@fragment export function fs(): vec4 { return vec4(t(1.), t(-1.), 0., 1.); }`,
      [5, 10, 0, 1],
    );
  });
  it('writes through a compound assignment', () => {
    agrees(
      `"use typeshade";
interface S { get a(): f32; set a(v: f32); }
class G implements S { a: f32 = 3; }
class H implements S { a: f32 = 4; }
function t(): f32 { let s: S = new H(); s.a += 2.; return s.a; }
@fragment export function fs(): vec4 { return vec4(t(), 0., 0., 1.); }`,
      [6, 0, 0, 1],
    );
  });
  it('compiles a getter of a contract with no class in its set', () => {
    agrees(
      `"use typeshade";
interface E { get a(): f32; }
function t(s: E): f32 { return s.a; }
@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.); }`,
      [1, 0, 0, 1],
    );
  });
});

describe('a class that lacks a getter or the field is not in the set', () => {
  it('leaves a class with a field of another type out', () => {
    bothRefuse(
      `"use typeshade";
interface S { get a(): f32 }
class G { a: i32 = 3; }
function t(s: S): f32 { return s.a; }
@fragment export function fs(): vec4 { return vec4(t(new G()), 0., 0., 1.); }`,
      'TS8003',
      'Argument 1 of "t" is G, and "t" takes S. A struct is its own type whatever its fields, so pass a value of type S.',
    );
  });
});

const optionalHead = `"use typeshade";
interface S { n: f32; area?(): f32 }
class A implements S { n: f32 = 1; area(): f32 { return 3.; } }
class B implements S { n: f32 = 2; }
class C { n: f32 = 1; area(): f32 { return 8.; } }
`;
const optionalProgram = (fn: string) =>
  `${optionalHead}${fn}
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), t(new C()), 1.); }`;

describe('an optional method of a contract reads as undefined in a class that lacks it (D-4)', () => {
  it('branches on the tag in a ?: test', () => {
    agrees(
      optionalProgram('function t(s: S): f32 { return s.area ? s.area() : 0.; }'),
      [3, 0, 8, 1],
    );
  });
  it('branches on the tag in an if and in its negation', () => {
    agrees(
      optionalProgram('function t(s: S): f32 { if (s.area) { return s.area(); } return -1.; }'),
      [3, -1, 8, 1],
    );
    agrees(
      optionalProgram('function t(s: S): f32 { if (!s.area) { return -1.; } return s.area(); }'),
      [3, -1, 8, 1],
    );
  });
  it('reads a comparison with undefined as the same test', () => {
    agrees(
      optionalProgram('function t(s: S): f32 { return s.area !== undefined ? s.area() : 0.; }'),
      [3, 0, 8, 1],
    );
    agrees(
      optionalProgram('function t(s: S): f32 { return s.area === undefined ? 0. : s.area(); }'),
      [3, 0, 8, 1],
    );
  });
  it('joins the test with && in one condition', () => {
    agrees(
      optionalProgram('function t(s: S): f32 { return s.area && s.area() > 1. ? 1. : 0.; }'),
      [1, 0, 1, 1],
    );
  });
  it('answers false for a contract that no class implements the method of', () => {
    agrees(
      `"use typeshade";
interface S { n: f32; area?(): f32 }
class B implements S { n: f32 = 2; }
function t(s: S): f32 { return s.area ? s.area() : 4.; }
@fragment export function fs(): vec4 { return vec4(t(new B()), 0., 0., 1.); }`,
      [4, 0, 0, 1],
    );
  });
  it('answers true for a contract that every class implements the method of', () => {
    agrees(
      `"use typeshade";
interface S { area?(): f32 }
class A implements S { area(): f32 { return 3.; } }
class C { area(): f32 { return 8.; } }
function t(s: S): f32 { return s.area ? s.area() : 4.; }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new C()), 0., 1.); }`,
      [3, 8, 0, 1],
    );
  });
  it('calls an optional method with an argument', () => {
    agrees(
      `"use typeshade";
interface S { n: f32; scale?(k: f32): f32 }
class A implements S { n: f32 = 1; scale(k: f32): f32 { return this.n * k; } }
class B implements S { n: f32 = 5; }
function t(s: S): f32 { return s.scale ? s.scale(4.) : s.n; }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), 0., 1.); }`,
      [4, 5, 0, 1],
    );
  });
  it('leaves a class whose method has another result type out of the set', () => {
    bothRefuse(
      `"use typeshade";
interface S { area?(): f32 }
class A implements S { area(): f32 { return 3.; } }
class D { area(): i32 { return 1; } }
function t(s: S): f32 { return s.area ? s.area() : 0.; }
@fragment export function fs(): vec4 { return vec4(t(new D()), 0., 0., 1.); }`,
      'TS8003',
      'Argument 1 of "t" is D, and "t" takes S. A struct is its own type whatever its fields, so pass a value of type S.',
    );
  });
  it('keeps the call form s.area?.() with gap row G-30', () => {
    bothRefuse(
      optionalProgram('function t(s: S): f32 { return s.area?.() ?? 0.; }'),
      'TS8099',
      '"?." before a call tests a function value, and a shader has none. Test the object first, "if (s !== undefined)", and call it there.',
    );
  });
});

describe('a generic interface that declares a method has one set for each set of type arguments (D-5)', () => {
  it('takes Box<f32> and Box<vec2> as two contracts', () => {
    agrees(
      `"use typeshade";
interface Box<T> { get(): T }
class A implements Box<f32> { get(): f32 { return 3.; } }
class B implements Box<f32> { r: f32 = 4; get(): f32 { return this.r; } }
class V implements Box<vec2> { get(): vec2 { return vec2(5., 6.); } }
function t(s: Box<f32>): f32 { return s.get(); }
function u(s: Box<vec2>): vec2 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(t(new A()) + t(new B()), u(new V()), 1.); }`,
      [7, 5, 6, 1],
    );
  });
});

describe('a generic contract with generic classes, fields and getters', () => {
  it('takes each instance of a generic class into the set of its type arguments', () => {
    agrees(
      `"use typeshade";
interface Box<T> { get(): T }
class Cell<T> implements Box<T> { v: T; constructor(v: T) { this.v = v; } get(): T { return this.v; } }
function t(s: Box<f32>): f32 { return s.get(); }
function u(s: Box<vec2>): vec2 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(t(new Cell<f32>(3.)), u(new Cell<vec2>(vec2(5., 6.))), 1.); }`,
      [3, 5, 6, 1],
    );
  });
  it('takes a class with no implements clause by its method types', () => {
    agrees(
      `"use typeshade";
interface Box<T> { get(): T }
class A { get(): f32 { return 3.; } }
class V { get(): vec2 { return vec2(5., 6.); } }
function t(s: Box<f32>): f32 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(t(new A()), 0., 0., 1.); }`,
      [3, 0, 0, 1],
    );
  });
  it('holds two classes of one instance in an array', () => {
    agrees(
      `"use typeshade";
interface Box<T> { get(): T }
class A implements Box<f32> { get(): f32 { return 3.; } }
class B implements Box<f32> { get(): f32 { return 4.; } }
@fragment export function fs(): vec4 {
  const a: array<Box<f32>, 2> = [new A(), new B()];
  return vec4(a[0].get(), a[1].get(), 0., 1.);
}`,
      [3, 4, 0, 1],
    );
  });
  it('reads a getter and a field of a generic contract', () => {
    agrees(
      `"use typeshade";
interface Holder<T> { get value(): T; n: f32 }
class A implements Holder<f32> { n: f32 = 1; get value(): f32 { return 3.; } }
class B implements Holder<f32> { n: f32 = 2; value: f32 = 6; }
function t(s: Holder<f32>): f32 { return s.value + s.n; }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), 0., 1.); }`,
      [4, 8, 0, 1],
    );
  });
  it('compiles a generic contract that no class implements', () => {
    agrees(
      `"use typeshade";
interface Box<T> { get(): T }
function t(s: Box<f32>): f32 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.); }`,
      [1, 0, 0, 1],
    );
  });
  it('keeps the refusal of a generic interface of fields alone (gap row G-06)', () => {
    bothRefuse(
      `"use typeshade";
interface P<T> { x: T }
function t(s: P<f32>): f32 { return s.x; }
@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.); }`,
      'TS8010',
      '"P" is a generic interface; a generic struct is written as a class, class P<T> { x: T } (surface §32).',
    );
  });
});

describe('a contract that extends an instance of a generic contract', () => {
  it('passes where the instance is expected', () => {
    agrees(
      `"use typeshade";
interface Box<T> { get(): T }
interface Named extends Box<f32> { n(): f32 }
class A implements Named { get(): f32 { return 3.; } n(): f32 { return 1.; } }
function t(s: Box<f32>): f32 { return s.get(); }
function u(s: Named): f32 { return t(s) + s.n(); }
@fragment export function fs(): vec4 { return vec4(u(new A()), 0., 0., 1.); }`,
      [4, 0, 0, 1],
    );
  });
  it('takes a method with a parameter of the type argument', () => {
    agrees(
      `"use typeshade";
interface Acc<T> { add(x: T): T }
class A implements Acc<f32> { add(x: f32): f32 { return x + 1.; } }
class B implements Acc<f32> { add(x: f32): f32 { return x * 2.; } }
function t(s: Acc<f32>): f32 { return s.add(5.); }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), 0., 1.); }`,
      [6, 10, 0, 1],
    );
  });
});
