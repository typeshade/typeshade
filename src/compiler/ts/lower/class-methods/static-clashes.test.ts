// Verifies: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import {
  fragmentProgram,
  takesAsTypeScript,
  typescriptValue,
} from '../../../../testing/typescript-value.js';

const chain = (accessors: string, exported: string): string =>
  `class A { ${accessors} }\nclass B extends A {}\nnamespace B { ${exported} }\n`;
const GET = 'static get v(): f32 { return 1.; }';

describe('an exported namespace member over an inherited accessor', () => {
  it('is assigned to an empty setter, so the getter still answers', () => {
    const pair = chain(`${GET} static set v(x: f32) {}`, 'export const v: f32 = 2.;');
    takesAsTypeScript(fragmentProgram('return B.v;', pair), 'f', [], 1);
    takesAsTypeScript(fragmentProgram('return C.v;', `${pair}class C extends B {}\n`), 'f', [], 1);
  });

  it('a constant that holds a function leaves the getter in place', () => {
    const pair =
      'type F = (a: f32) => f32;\nfunction g1(a: f32): f32 { return a + 1.; }\n' +
      'function g2(a: f32): f32 { return a + 2.; }\n' +
      chain('static get v(): F { return g1; } static set v(x: F) {}', 'export const v = g2;');
    const body = 'const g = B.v; return g(1.) * 10. + B.v(1.);';
    takesAsTypeScript(fragmentProgram(body, pair), 'f', [], 22);
  });

  it('is not read past the getter through a class with type parameters', () => {
    const generic =
      `class A { ${GET} static set v(x: f32) {} }\nclass G<T> extends A {}\n` +
      'namespace G { export const v: f32 = 2.; }\n';
    const source = fragmentProgram('return G.v;', generic);
    expect(typescriptValue(source)).toBe(1);
    bothRefuse(
      source,
      'TS8035',
      '"G.v" is a static of a class with type parameters, and reading it through "G" is not ' +
        'supported yet here. Declare "v" in a class with no type parameters, and read it there.',
    );
  });

  it('a function export leaves the getter in place for a call and for a value', () => {
    const pair =
      'type F = (a: f32) => f32;\nfunction g1(a: f32): f32 { return a + 1.; }\n' +
      chain(
        'static get m(): F { return g1; } static set m(x: F) {}',
        'export function m(a: f32): f32 { return a + 2.; }',
      );
    const body = 'const g = B.m; return g(1.) * 100. + B.m(1.) * 10. + (B.m === g1 ? 1. : 0.);';
    takesAsTypeScript(fragmentProgram(body, pair), 'f', [], 221);
  });

  it('is refused over a getter alone, where JavaScript throws', () => {
    const source = fragmentProgram('return B.v;', chain(GET, 'export const v: f32 = 2.;'));
    expect(() => typescriptValue(source)).toThrow(TypeError);
    bothRefuse(
      source,
      'TS8035',
      'JavaScript assigns the exported "B.v" to the class, and "A" declares "v" as a getter with ' +
        'no setter, so it throws a TypeError. Rename one of them.',
    );
  });

  const runs =
    'JavaScript assigns the exported "B.v" to the class, which runs the setter "v" of "A", and ' +
    '"v" then reads its getter. That is not supported yet. Rename one of them.';

  it('is refused where the setter has a body, or where the namespace reads the bare name', () => {
    bothRefuse(
      fragmentProgram(
        'return A.n;',
        chain(
          `static n: f32 = 0.; ${GET} static set v(x: f32) { A.n = x; }`,
          'export const v: f32 = 2.;',
        ),
      ),
      'TS8035',
      runs,
    );
    bothRefuse(
      fragmentProgram(
        'return B.r();',
        chain(
          `${GET} static set v(x: f32) {}`,
          'export const v: f32 = 2.; export function r(): f32 { return v; }',
        ),
      ),
      'TS8035',
      runs,
    );
  });

  it('is the member itself over a field or a method', () => {
    const field = chain('static v: f32 = 1.;', 'export const v: f32 = 2.;');
    takesAsTypeScript(fragmentProgram('return B.v * 10. + A.v;', field), 'f', [], 21);
  });
});
