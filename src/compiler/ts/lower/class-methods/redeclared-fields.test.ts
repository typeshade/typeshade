import { describe, expect, it } from 'bun:test';
import { compile } from '../../compile.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const BASE = `"use typeshade";
class B {
  b: f32;
  constructor(x: f32) { this.b = x; }
  go(): f32 { return this.b; }
}
`;
const READ = `
export function t(x: f32): f32 { return new D(x).b; }`;

describe('a field that a derived class declares again (#3196)', () => {
  it.each([
    ['class D extends B { override b!: f32; }', 'D'],
    ['class D extends B { b!: f32; }', 'D'],
    [
      'class D extends B { override b!: f32; constructor(x: f32) { super(x); if (x > 9.) { this.b = 1.; } } }',
      'D',
    ],
    ['class M extends B { override b!: f32; } class D extends M { k: f32 = 1.; }', 'M'],
  ])('may not leave it with no value: %s', (classes, own) => {
    bothRefuse(
      `${BASE}${classes}${READ}`,
      'TS8035',
      `"${own}" declares "b" again with no value, so JavaScript sets the field to undefined ` +
        `after the constructor of "B" ran. To keep the value of "B", remove this declaration or ` +
        `write "declare" before it. To replace it, give "b" a value here or in the constructor ` +
        `of "${own}".`,
    );
  });

  it.each([
    ['class D extends B { declare b: f32; }', 2],
    ['class D extends B { override b: f32 = 7.; }', 7],
    [
      'class D extends B { override b: f32; constructor(x: f32) { super(x); this.b = this.go2(); } go2(): f32 { return 4.; } }',
      4,
    ],
    ['class D extends B { constructor(public override b: f32) { super(b + 1.); } }', 2],
  ])('gives the value that JavaScript gives: %s', (classes, value) => {
    expect(bothTake(`${BASE}${classes}${READ}`).result.eval('t', [2])).toBe(value);
  });

  it('is undefined between "super(...)" and the first value', () => {
    bothRefuse(
      `${BASE}class D extends B {
  override b: f32;
  c: f32 = 0.;
  constructor(x: f32) { super(x); this.c = this.go(); this.b = 1.; }
}
export function t(x: f32): f32 { return new D(x).c; }`,
      'TS8035',
      `This reads "b" while "D" is built, after its declaration of "b" set the field to ` +
        `undefined in JavaScript. Give "b" a value in that declaration.`,
    );
  });

  it.each([
    [
      'class A { b!: f32; s(v: f32): void { this.b = v; } } class D extends A { override b!: f32; }',
      'const d = new D(); d.s(x); return d.b;',
      2,
    ],
    [
      'class A { b: f32 = 1.; } class D extends A { override b!: f32; k: f32 = this.i(); i(): f32 { this.b = 6.; return 1.; } }',
      'return new D().b;',
      6,
    ],
  ])(
    'takes one that the base gives no value, or that an initializer sets: %s',
    (classes, body, value) => {
      const source = `"use typeshade";\n${classes}\nexport function t(x: f32): f32 { ${body} }`;
      const result = compile(source, { fileName: 'again.shade.ts' });
      expect(result.diagnostics).toEqual([]);
      expect(result.eval('t', [2])).toBe(value);
    },
  );
});
