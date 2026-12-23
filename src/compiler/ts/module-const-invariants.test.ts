import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { expectValue, takeForm, wgslAt } from '../../testing/direct-form.js';

const program = (...lines: string[]): string => `"use typeshade"\n${lines.join('\n')}`;

const ONE = 'export function f(): f32 { return 1.; }';

const declaredCall = (shown: string, call: string, what = 'calls a function'): string =>
  `${shown} must be constant, and "${call}" ${what} this file declares. ` +
  'A module constant is folded before any function exists, so build the value inside the ' +
  'function that reads it.';

describe('a module constant that calls what the file declares', () => {
  it('names a function reached through a class', () => {
    bothRefuse(
      program('class C { static f(): f32 { return 1.; } }', 'const K = C.f();', ONE),
      'TS8003',
      declaredCall('Module const "K"', 'C.f()'),
    );
  });

  it('names a function reached through a namespace', () => {
    bothRefuse(
      program('namespace N { export function g(): f32 { return 1.; } }', 'const K = N.g();', ONE),
      'TS8003',
      declaredCall('Module const "K"', 'N.g()'),
    );
  });

  it('names the constant as written, with its namespaces, and not as emitted', () => {
    bothRefuse(
      program(
        'function g(): f32 { return 1.; }',
        'namespace A { export namespace B { export const K = g(); } }',
        ONE,
      ),
      'TS8003',
      declaredCall('Module const "A.B.K"', 'g()'),
    );
  });

  it('says nothing more at a read of the refused constant', () => {
    bothRefuse(
      program(
        'function g(): f32 { return 1.; }',
        'const K = g();',
        'export function f(): f32 { return K + K; }',
      ),
      'TS8003',
      declaredCall('Module const "K"', 'g()'),
    );
  });

  it('does not walk the body of a function written in the initializer', () => {
    bothRefuse(
      program(
        'function g(x: f32): f32 { return x; }',
        'const K = vec3(((x: f32): f32 => g(x))(1.), 2., 3.);',
        ONE,
      ),
      'TS8004',
      'Unknown function "((x: f32): f32 => g(x))". Declare it in this file, or import it from another shader module.',
    );
  });
});

describe('a module constant of a vector with a divisor it can prove is zero (change 0169, D7, D8)', () => {
  it('takes a remainder by a vector with a zero component, as a constant and a variable', () => {
    for (const [declare, read] of [
      ['const Y', 'Y.y'],
      ['let Y', 'Y.y'],
    ]) {
      const halves = takeForm(read, '', `${declare} = vec3(1., 2., 3.) % vec3(1., 0., 1.);`);
      expect(wgslAt(halves, 'O0')).toMatch(/_k_Y = |\n {2}Y = /);
      expect(expectValue(halves, 1)).toBeNaN();
    }
  });

  it('takes a remainder by an earlier constant with a zero component', () => {
    const halves = takeForm(
      'Y.y',
      '',
      'const Z = vec3(1., 0., 1.);\nconst Y = vec3(1., 2., 3.) % Z;',
    );
    expect(wgslAt(halves, 'O0')).toContain('let _k_Y = ');
    expect(expectValue(halves, 1)).toBeNaN();
  });

  it('takes a division by a vector with a zero component, and a zero inside a constructor', () => {
    const d8 = takeForm('Y.y', '', 'const A = vec3(1., 2., 3.);\nconst Y = A / vec3(1., 0., 1.);');
    expect(wgslAt(d8, 'O0')).toContain('let _k_Y = ');
    expect(expectValue(d8, 1)).toBe(Infinity);
    const d7 = takeForm('Y.x', '', 'const Y = vec3(1. / 0., 1., 1.);');
    expect(wgslAt(d7, 'O0')).toContain('let _k_Y = ');
    expect(expectValue(d7, 1)).toBe(Infinity);
  });

  it('takes a divisor with no zero component', () => {
    const halves = bothTake(program('const Y = vec3(1., 2., 3.) / vec3(1., 2., 1.);', ONE));
    expect(halves.result.wgsl).toContain('const Y');
  });
});

describe('a static field that shares its emitted name with another', () => {
  it('is declared once, and the second is the one the sentence names', () => {
    bothRefuse(
      program(
        'class S { static K: f32 = 1.; static #K: f32 = 2.; static get(): f32 { return S.K; } }',
        'export function f(): f32 { return S.get(); }',
      ),
      'TS8035',
      '"S.K" and "S.#K" would both be the module constant "S_K": a private name is emitted without its "#". Rename one of them.',
    );
  });
});

describe('a static field that holds a function', () => {
  it('is a static method, and no module constant', () => {
    bothTake(
      program(
        'class S { static twice = (x: f32): f32 => x * 2.; }',
        'export function f(): f32 { return S.twice(1.); }',
      ),
    );
  });
  it('is refused once where the program writes it', () => {
    bothRefuse(
      program(
        'class S { static twice = (x: f32): f32 => x * 2.; static set(): void { S.twice = S.twice; } }',
        'export function f(): f32 { return S.twice(1.); }',
      ),
      'TS8035',
      'Static field "S.twice" holds a function and the program writes it, so it is a variable of the module, and a module variable that holds a function is not supported yet.',
    );
  });
});

describe('a module constant refused once leaves its uses silent', () => {
  it('a list that spreads a list', () => {
    bothRefuse(
      program(
        'const A: array<f32, 2> = [1., 2.];',
        'const B: array<f32, 4> = [...A, 3., 4.];',
        'export function f(): f32 { return B[0] + B[1]; }',
      ),
      'TS8013',
      '"...A" spreads a list into a list, which a shader array does not do: write its elements, A[0], A[1].',
    );
  });

  it('an annotation of a type nothing declares', () => {
    bothRefuse(
      program('const K: Foo = 1.;', 'export function f(): f32 { return K + K; }'),
      'TS8002',
      'Unknown type "Foo". Declare it in this file, or import it from another shader module.',
    );
  });

  it('an annotation that is no scalar type, beside a scalar value', () => {
    bothRefuse(
      program('const K: vec3 = 1.;', ONE),
      'TS8003',
      'Module const "K" must be f32, i32, u32, or bool for now.',
    );
  });
});

describe('a module constant of a struct type', () => {
  it('reads its annotation to find the struct its object literal builds', () => {
    const halves = bothTake(
      program(
        'interface P { x: f32; y: f32; }',
        'const O: P = { x: 0., y: 1. };',
        'export function f(): f32 { return O.y; }',
      ),
    );
    expect(halves.result.wgsl).toContain('const O: P');
  });
});
