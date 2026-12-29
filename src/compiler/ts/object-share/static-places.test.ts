// Verifies: Rule 8.8, Rule 8.13 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const program = (body: string, inSubclass = false): string => {
  const go = `static go(): f32 { ${body} }`;
  return `"use typeshade";
interface P { a: f32; b: f32; }
class T {
  static s: P = { a: 1., b: 2. };
  static xs: array<P, 2> = [{ a: 1., b: 2. }, { a: 3., b: 4. }];
  static renew(): void { T.s = { a: 5., b: 6. }; }
  static relist(): void { T.xs = [{ a: 5., b: 6. }, { a: 7., b: 8. }]; }
  static write(): void { T.s.a = 9.; }
  ${inSubclass ? '' : go}
}
class U extends T { ${inSubclass ? go : ''} }
export function t(x: f32): f32 { return ${inSubclass ? 'U' : 'T'}.go(); }
`;
};

const agrees = (source: string, want: number): void => {
  expect(typescriptValue(source, 't', [1])).toBe(want);
  takesAsTypeScript(source, 't', [1], want);
};

describe('a name of a static field that a static method replaces', () => {
  it.each([
    ['this.s', 'const q = this.s; T.renew(); return q.a;', 1],
    ['T.s', 'const q = T.s; T.renew(); return q.a;', 1],
    ['an element', 'const q = this.xs[1]; T.relist(); return q.a;', 3],
    ['with a write into the new object', 'const q = this.s; T.renew(); T.write(); return q.a;', 1],
  ] as const)('keeps the object: %s', (_, body, want) => {
    agrees(program(body), want);
  });

  it.each(['this.s', 'super.s', 'T.s', 'U.s'])('keeps the object in a subclass: %s', (place) => {
    agrees(program(`const q = ${place}; T.renew(); return q.a;`, true), 1);
  });

  it('sees a write through the class', () => {
    agrees(program('const q = this.s; T.write(); return q.a;'), 9);
  });

  it.each([
    ['this.s', 'T.s = { a: 7., b: 7. }; return q.a;'],
    ['this.s', 'T.renew(); q.b = 4.; return q.a;'],
    ['T.s', 'this.s = { a: 7., b: 7. }; return q.a;'],
  ])('is refused where a copy could differ: %s, %s', (place, rest) => {
    bothRefuse(
      program(`const q = ${place}; ${rest}`),
      'TS8099',
      `"q" names "${place}", and this statement puts another object there while "q" is still ` +
        'used. That is not supported yet (change 0142, stage 2). Read what you need from "q" ' +
        'before this statement.',
    );
  });
});
