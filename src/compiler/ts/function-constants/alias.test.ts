// Verifies: Rule 8.18, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const PLAIN = 'static m(a: f32): f32 { return a * 5.; }';
const GENERIC = 'static m<T extends f32>(a: T): f32 { return a * 5.; }';
const HELD = 'v: U; constructor(v: U) { this.v = v; }';
const ADD = 'let s = 1.; s += g(x); return s;';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}export function f(x: f32): f32 { ${body} }\n`;

describe('a const that names a static method of a generic class (issue #3339)', () => {
  it.each([
    ['a method', PLAIN],
    ['a generic method', GENERIC],
  ])('calls %s of a class that the program builds', (_, method) => {
    const top = `class C<U> { ${HELD} ${method} }\n`;
    const body = `const c = new C<f32>(x); ${ADD.replace('return s', 'return s + c.v')}`;
    expect(bothTake(file(`${top}const g = C.m;\n`, body)).result.eval('f', [2])).toBe(13);
    expect(bothTake(file(top, `const g = C.m; ${body}`)).result.eval('f', [2])).toBe(13);
  });

  const why =
    '"C.m" is a static of a class with type parameters, and reading it through "C" is not ' +
    'supported yet here. Declare "m" in a class with no type parameters, and read it there.';

  it('is refused where the program builds none, as the call of the method is', () => {
    const top = `class C<U> { ${PLAIN} }\n`;
    bothRefuse(file(top, 'let s = 1.; s += C.m(x); return s;'), 'TS8022', why);
    const uncallable = (name: string): string =>
      `"${name}" is not a function that can be called here.`;
    bothRefuse(file(`${top}const g = C.m;\n`, ADD), 'TS8004', uncallable('g'));
    bothRefuse(
      file(`${top}const g: (a: f32) => f32 = C.m;\n`, ADD),
      'TS8099',
      '"C.m" is a function, and a shader has no function values: nothing at run time can hold ' +
        'one, return one or choose between two. Call it where its value is needed, "C.m(...)", ' +
        'or hand it to a parameter that takes a function (Rule 8.18).',
    );
    const field = `${top}class H { static k = C.m; }\n`;
    bothRefuse(file(field, ADD.replace('g(x)', 'H.k(x)')), 'TS8004', uncallable('H.k'));
  });

  it('is taken where nothing calls it', () => {
    const top = `class C<U> { ${PLAIN} }\nconst g = C.m;\n`;
    expect(bothTake(file(top, 'return x;')).result.eval('f', [2])).toBe(2);
    expect(bothTake(file(top, 'return g === g ? 1. : 0.;')).result.eval('f', [2])).toBe(1);
  });
});
