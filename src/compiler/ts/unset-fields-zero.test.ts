import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const program = (derived: string, body = 'return new D(x).s;'): string => `"use typeshade";
class B {
  s: f32;
  constructor(q: f32) { this.s = this.v() + q; }
  v(): f32 { return 1.; }
}
class D extends B { ${derived} }
function id(o: D): D { return o; }
function set(o: D): void { o.b = 3.; }
export function t(x: f32): f32 { ${body} }`;

describe('an optional field that a base constructor reads (change 0098, D7)', () => {
  it.each([
    ['b: f32 | undefined; v(): f32 { return this.b ?? 7.; }', 'return new D(x).s;', 9],
    ['b?: f32; v(): f32 { return this.b ?? 7.; }', 'return new D(x).s;', 9],
    ['b: f32 | undefined; v(): f32 { return id(this).b ?? 7.; }', 'return new D(x).s;', 9],
    [
      'b: f32 | undefined; constructor(q: f32) { super(q); this.b = 3.; } v(): f32 { return this.b ?? 7.; }',
      'const d = new D(x); return d.s * 100. + d.v();',
      903,
    ],
    [
      'b: f32 | undefined = 4.; v(): f32 { return this.b ?? 7.; }',
      'const d = new D(x); return d.s * 100. + d.v();',
      904,
    ],
  ])('reads the absent value: %s', (derived, body, want) => {
    const { result } = takesAsTypeScript(program(derived, body), 't', [2], want);
    expect(result.diagnostics).toEqual([]);
  });
});

describe('a field that nothing sets in the construction (change 0098, D7)', () => {
  it.each([
    ['b: f32; v(): f32 { return this.b; }', 'return new D(x).s;'],
    ['b!: f32; v(): f32 { return this.b; }', 'return new D(x).s;'],
    ['b: f32; v(): f32 { return id(this).b; }', 'return new D(x).s;'],
    ['b: f32; v(): f32 { return this.b; }', 'const d = new D(x); d.b = 4.; return d.s;'],
  ])('is the zero of its type: %s', (derived, body) => {
    expect(bothTake(program(derived, body)).result.eval('t', [2])).toBe(2);
  });

  it('is refused where the construction sets it later', () => {
    const sentence = (reader: string): string =>
      `${reader} while the constructor of "B" runs, before "D" gives "b" a value: JavaScript reads ` +
      `undefined there. Move the call out of "B", to the constructor of "D" after "super(...)", or ` +
      `declare "b" in "B".`;
    for (const [sets, says] of [
      ['this.b = 3.;', sentence('"D.v" reads "this.b"')],
      ['set(this);', sentence('This reads "b" of an object')],
    ] as const)
      bothRefuse(
        program(`b: f32; constructor(q: f32) { super(q); ${sets} } v(): f32 { return this.b; }`),
        'TS8035',
        says,
      );
  });
});
