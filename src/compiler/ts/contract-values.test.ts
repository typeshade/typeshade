// Verifies: Rule 6.9 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';

const contract = `interface Shape {
  area(): f32;
}
class Disc implements Shape {
  r: f32 = 1;
  area(): f32 { return 3. * this.r * this.r; }
}
class Sq implements Shape {
  s: f32 = 2;
  area(): f32 { return this.s * this.s; }
}
class Tri {
  b: f32 = 4;
  area(): f32 { return this.b * 0.5; }
}
`;
const program = (head: string, body: string) => `"use typeshade";
${contract}${head}
@fragment export function fs(): vec4 { ${body} }
`;

function agrees(head: string, body: string, expected: number[]) {
  const { result } = bothTake(program(head, body));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

describe('a value typed by a contract holds a tag (proposal 0166)', () => {
  it('takes a contract-typed parameter and branches on the tag', () => {
    agrees(
      'function t(s: Shape): f32 { return s.area(); }',
      'return vec4(t(new Disc()), t(new Sq()), 0., 1.);',
      [3, 4, 0, 1],
    );
  });
  it('holds either class in one local chosen by ?:', () => {
    agrees(
      '',
      'const x = 1.; const s: Shape = x > 0 ? new Disc() : new Sq(); return vec4(s.area(), 0., 0., 1.);',
      [3, 0, 0, 1],
    );
  });
  it('holds two classes in one sized array', () => {
    agrees(
      '',
      'const a: array<Shape, 2> = [new Disc(), new Sq()]; return vec4(a[0].area(), a[1].area(), 0., 1.);',
      [3, 4, 0, 1],
    );
  });
  it('takes a class with no implements clause by its members (structural typing)', () => {
    agrees(
      'function t(s: Shape): f32 { return s.area(); }',
      'return vec4(t(new Tri()), 0., 0., 1.);',
      [2, 0, 0, 1],
    );
  });
  it('holds a contract in a field', () => {
    agrees(
      'class H { s: Shape = new Disc(); }',
      'const h = new H(); return vec4(h.s.area(), 0., 0., 1.);',
      [3, 0, 0, 1],
    );
  });
  it('takes a subclass of a member', () => {
    agrees(
      'class Big extends Disc { area(): f32 { return 9.; } } function t(s: Shape): f32 { return s.area(); }',
      'return vec4(t(new Big()), t(new Disc()), 0., 1.);',
      [9, 3, 0, 1],
    );
  });
  it('lets a concrete subclass of an abstract class enter, and the abstract class never', () => {
    agrees(
      'abstract class B implements Shape { abstract area(): f32; } class D extends B { area(): f32 { return 7.; } } function t(s: Shape): f32 { return s.area(); }',
      'return vec4(t(new D()), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
  it('reads a field of the contract and calls a method of it', () => {
    const { result } = bothTake(`"use typeshade";
interface F { r: f32; get(): f32; }
class A implements F { r: f32 = 3; get(): f32 { return this.r; } }
class B implements F { r: f32 = 5; get(): f32 { return this.r * 2.; } }
function t(s: F): f32 { return s.r + s.get(); }
@fragment export function fs(): vec4 { return vec4(t(new A()), t(new B()), 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([6, 15, 0, 1]);
  });
  it('reads a type alias of an object literal type with a method as one contract', () => {
    const { result } = bothTake(`"use typeshade";
type S = { area(): f32 };
class A implements S { area(): f32 { return 3.; } }
function t(s: S): f32 { return s.area(); }
@fragment export function fs(): vec4 { return vec4(t(new A()), 0., 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([3, 0, 0, 1]);
  });
  it('passes a value of a contract that extends a contract where the base contract is expected', () => {
    const { result } = bothTake(`"use typeshade";
interface Shape { area(): f32; }
interface S2 extends Shape { n(): f32; }
class N implements S2 { area(): f32 { return 2.; } n(): f32 { return 5.; } }
class M implements Shape { area(): f32 { return 100.; } }
function a(s: Shape): f32 { return s.area(); }
function t(s: S2): f32 { return a(s) + s.n(); }
@fragment export function fs(): vec4 { return vec4(t(new N()), a(new M()), 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([7, 100, 0, 1]);
  });
  it('narrows with instanceof to a class of the set', () => {
    agrees(
      'function t(s: Shape): f32 { if (s instanceof Disc) { return s.r; } return 0.; }',
      'return vec4(t(new Disc()), t(new Sq()), 0., 1.);',
      [1, 0, 0, 1],
    );
  });
  it('lowers the call of a contract with no class in its set to the zero of the result', () => {
    const { result } = bothTake(`"use typeshade";
interface E { m(): f32; }
function t(s: E): f32 { return s.m(); }
@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([1, 0, 0, 1]);
  });
  it('keeps <T extends Shape> as the form with no tag', () => {
    agrees(
      'function t<T extends Shape>(s: T): f32 { return s.area(); }',
      'return vec4(t(new Disc()), t(new Sq()), 0., 1.);',
      [3, 4, 0, 1],
    );
  });
});

describe('what a contract does not take yet (proposal 0166, Deviations)', () => {
  it('refuses an optional method', () => {
    bothRefuse(
      `"use typeshade";
interface S { area?(): f32; }
class A implements S { area(): f32 { return 3.; } }
function t(s: S): f32 { return 1.; }
@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.); }`,
      'TS8010',
      '"S" declares the optional method "area", and a value of an optional method is not supported yet (proposal 0166, item 10): declare it without "?".',
    );
  });
});
