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
  static own(): void { this.s = { a: 5., b: 6. }; }
  static ownWrite(): void { this.s.a = 9.; }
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
    ['replaced through this', 'const q = T.s; T.own(); return q.a;', 1],
    ['named and replaced through this', 'const q = this.s; this.own(); return q.a;', 1],
    ['with a write through this', 'const q = this.s; T.own(); T.ownWrite(); return q.a;', 1],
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

const REDECLARED = (go: string, body: string): string => `"use typeshade";
interface P { a: f32; }
let m: P = { a: 1. };
function renew(): f32 { m = { a: 80. }; return 1.; }
class K { v: f32 = renew(); static make(): K { return new this(); } }
class T {
  static s: P = { a: 1. };
  static re(): void { this.s = { a: 5. }; }
  static w(): void { this.s.a = 7.; }
  static go(): f32 { ${go} }
}
class U extends T {
  static s: P = { a: 2. };
  static ru(): void { U.s = { a: 6. }; }
  static up(): f32 { const q = super.s; T.re(); return q.a; }
}
export function t(x: f32): f32 { ${body} }
`;

const withoutSuper = (body: string, go = 'return 0.;'): string =>
  REDECLARED(go, body).replace(/ {2}static up.*\n/, '');

describe('a static field that a subclass declares again', () => {
  it.each([
    ['is another place', 'const q = T.s; U.re(); T.w(); return q.a;', 7],
    ['is written apart', 'const q = T.s; U.re(); q.a = 3.; return q.a * 10. + T.s.a;', 33],
  ] as const)('%s', (_, body, want) => {
    agrees(withoutSuper(body), want);
  });

  it('is the one of the class that the method is called on', () => {
    agrees(withoutSuper('return U.go();', 'const q = this.s; U.ru(); return q.a;'), 2);
    agrees(withoutSuper('return T.go();', 'const q = this.s; U.ru(); return q.a;'), 1);
  });

  it('keeps the object that the method replaces through this', () => {
    agrees(withoutSuper('const q = U.s; U.re(); return q.a;'), 2);
    agrees(REDECLARED('return 0.;', 'return U.up();'), 1);
  });

  it('is made by new this()', () => {
    const body = 'const q = m; const k = K.make(); return q.a;';
    agrees(withoutSuper(body), 1);
  });
});

const INHERITED = (body: string): string => `"use typeshade";
interface P { a: f32; }
class T {
  static xs: array<P, 2> = [{ a: 1. }, { a: 3. }];
  static put(): void { this.xs[0] = { a: 7. }; }
  static swap(): void { [this.xs[0], this.xs[1]] = [this.xs[1], this.xs[0]]; }
  static get next(): f32 { this.xs[0] = { a: 8. }; return 1.; }
}
class U extends T { static u: f32 = 1.; }
class Z extends U { static z: f32 = 1.; }
class Maker { v: f32; constructor() { U.put(); this.v = 1.; } }
function run(): void { Z.put(); }
export function t(x: f32): f32 { ${body} }
`;

describe('a static field that a subclass inherits', () => {
  for (const name of ['T', 'U', 'Z'])
    for (const by of [
      'T.put();',
      'U.put();',
      'Z.put();',
      'const n = U.next;',
      'run();',
      'const m = new Maker();',
    ])
      it(`is one place under each class: ${name}.xs[0], ${by}`, () => {
        agrees(INHERITED(`const q = ${name}.xs[0]; ${by} return q.a;`), 1);
      });

  it.each(['T', 'U', 'Z'])('is refused where a swap moves the element: %s.swap()', (by) => {
    bothRefuse(
      INHERITED(`const q = U.xs[0]; ${by}.swap(); return q.a;`),
      'TS8099',
      '"q" names "U.xs[0]", and this statement puts another object there while "q" is still ' +
        'used. That is not supported yet (change 0142, stage 2). Read what you need from "q" ' +
        'before this statement.',
    );
  });
});
