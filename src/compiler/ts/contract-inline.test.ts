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

describe('an inline object type with a method names a contract (proposal 0166, D-2)', () => {
  it('takes two classes through the inline spelling', () => {
    agrees(
      `"use typeshade";
class A { area(): f32 { return 3.; } }
class B { r: f32 = 4; area(): f32 { return this.r; } }
function t(s: { area(): f32 }): f32 { return s.area(); }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), 0., 1.); }`,
      [3, 4, 0, 1],
    );
  });
  it('names the same contract as the alias', () => {
    agrees(
      `"use typeshade";
type S = { area(): f32 };
class A { area(): f32 { return 3.; } }
function t(s: { area(): f32 }): f32 { return s.area(); }
function u(s: S): f32 { return t(s); }
@fragment export function fs(): vec4 { return vec4(u(new A()), t(new A()), 0., 1.); }`,
      [3, 3, 0, 1],
    );
  });
});

const refusalOf = (name: string): string =>
  `Argument 1 of "t" is ${name}, and "t" takes S. A struct is its own type whatever its fields, so pass a value of type S.`;

describe('structural membership compares parameter and result types (proposal 0166, D-6)', () => {
  const head = `"use typeshade";
interface S { area(k: f32): f32; }
function t(s: S): f32 { return s.area(2.); }
`;
  it('takes a class with the members and no implements clause', () => {
    agrees(
      `${head}class A { area(k: f32): f32 { return k * 3.; } }
class B { area(k: f32): f32 { return k; } }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), 0., 1.); }`,
      [6, 2, 0, 1],
    );
  });
  it('keeps out a class whose result type differs', () => {
    bothRefuse(
      `${head}class A { area(k: f32): f32 { return k * 3.; } }
class Bad { area(k: f32): vec2 { return vec2(k, k); } }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new Bad()).x, 0., 1.); }`,
      'TS8003',
      refusalOf('Bad'),
    );
  });
  it('keeps out a class whose parameter type differs', () => {
    bothRefuse(
      `${head}class A { area(k: f32): f32 { return k * 3.; } }
class Bad { area(k: vec2): f32 { return k.x; } }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new Bad()), 0., 1.); }`,
      'TS8003',
      refusalOf('Bad'),
    );
  });
});

describe('two instances of one generic class enter a contract (proposal 0166, D-10)', () => {
  it('takes Box<f32> and Box<vec2> through one contract each', () => {
    agrees(
      `"use typeshade";
interface G { get(): f32; }
interface H { get(): vec2; }
class Box<T> { v: T; constructor(v: T) { this.v = v; } get(): T { return this.v; } }
function f(s: G): f32 { return s.get(); }
function h(s: H): vec2 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(f(new Box<f32>(2.)), h(new Box<vec2>(vec2(3., 4.))), 1.); }`,
      [2, 3, 4, 1],
    );
  });
  it('holds two instances in the set of one contract', () => {
    agrees(
      `"use typeshade";
interface G { get(): f32; }
class Box<T> { v: T; constructor(v: T) { this.v = v; } get(): f32 { return 1.; } }
function f(s: G): f32 { return s.get(); }
@fragment export function fs(): vec4 { return vec4(f(new Box<f32>(2.)), f(new Box<i32>(3)), 0., 1.); }`,
      [1, 1, 0, 1],
    );
  });
  it('holds Box<f32> and Box<vec2> in one array with a field of each type', () => {
    agrees(
      `"use typeshade";
interface G { get(): f32; }
class Box<T> { v: T; n: f32 = 5.; constructor(v: T) { this.v = v; } get(): f32 { return this.n; } }
@fragment export function fs(): vec4 { const a: array<G, 2> = [new Box<f32>(2.), new Box<vec2>(vec2(3., 4.))]; return vec4(a[0].get(), a[1].get(), 0., 1.); }`,
      [5, 5, 0, 1],
    );
  });
});
