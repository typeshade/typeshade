// Verifies: Rule 7.2, Rule 7.10 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const program = (members: string, value: string, declared = ''): string => `"use typeshade";
class A { ${members} }
${declared}
function id(o: A): A { return o; }
export function t(x: f32): f32 { return ${value}; }`;

const V = 'v(): f32 { return this.a; }';

const says = (
  field = 'a',
  fix = `Give "${field}" an initializer, or move the read below the assignment that sets it.`,
): string =>
  `This reads "${field}" of an object while the constructor of "A" runs, before "${field}" has a ` +
  `value: JavaScript reads undefined there. ${fix}`;

describe('a class field that the same construction sets later (change 0098, amendment 3)', () => {
  it.each([
    [`t: f32; a: f32; constructor(q: f32) { this.t = this.v(); this.a = q; } ${V}`, 'new A(x).t'],
    ['t: f32; a: f32; constructor(q: f32) { this.t = this.a; this.a = q; }', 'new A(x).t'],
    ['t: f32; a: f32; constructor(q: f32) { this.t = id(this).a; this.a = q; }', 'new A(x).t'],
    ['a: f32; constructor(q: f32) { this.a += q; }', 'new A(x).a'],
    ['a: f32; constructor(q: f32) { this.a = this.a + q; }', 'new A(x).a'],
    [
      'a: f32; constructor(q: f32) { this.add(q); } add(q: f32): void { this.a += q; }',
      'new A(x).a',
    ],
    [
      `t: f32; a: f32; constructor(q: f32) { if (q > 0.) { this.a = q; } this.t = this.v(); } ${V}`,
      'new A(x).t',
    ],
    [
      't: f32; a: array<f32, 2>; constructor(q: f32) { this.t = this.a[0]; this.a = [q, q]; }',
      'new A(x).t',
    ],
  ])('may not be read first: %s', (members, value) => {
    bothRefuse(program(members, value), 'TS8035', says());
  });

  it('names a private field as it is written', () => {
    bothRefuse(
      program(
        't: f32; #a: f32; constructor(q: f32) { this.t = this.#a; this.#a = q; }',
        'new A(x).t',
      ),
      'TS8035',
      says('#a'),
    );
  });

  it('may not be read by an initializer above its own', () => {
    bothRefuse(
      program(`t: f32 = this.v(); a: f32 = 3.; ${V}`, 'new A().t'),
      'TS8035',
      says('a', 'Move the read below the declaration of "a".'),
    );
  });

  it('may not be read in the base where the derived class sets it', () => {
    bothRefuse(
      program(
        `a: f32; t: f32; constructor() { this.t = this.v(); } ${V}`,
        'new D(x).t',
        'class D extends A { constructor(q: f32) { super(); this.a = q; } }',
      ),
      'TS8035',
      says(),
    );
  });

  it.each([
    [
      `t: f32; a: f32; constructor(q: f32) { this.a = q; this.t = this.v(); } ${V}`,
      'new A(x).t',
      2,
    ],
    [`a: f32 = 3.; t: f32 = this.v(); ${V}`, 'new A().t', 3],
    ['a: f32 = 0.; constructor(q: f32) { this.a += q; }', 'new A(x).a', 2],
    [
      't: f32; a: f32; constructor(q: f32) { this.set(q); this.t = this.a; } set(q: f32): void { this.a = q; }',
      'new A(x).t',
      2,
    ],
    [
      't: f32; a: f32; constructor(q: f32) { if (q > 0.) { this.a = q; } else { this.a = 1.; } this.t = this.a; }',
      'new A(x).t',
      2,
    ],
    [
      't: f32; a: f32 | undefined; constructor(q: f32) { this.t = this.a ?? 7.; this.a = q; }',
      'new A(x).t',
      7,
    ],
  ])('may be read after it, and an optional field before it: %s', (members, value, want) => {
    takesAsTypeScript(program(members, value), 't', [2], want);
  });
});

describe('a class field that is no such read (change 0098, amendment 3)', () => {
  it.each([
    ['a: f32; constructor() {}', 'new A().a', 0],
    ['a: array<f32, 4>; constructor(q: f32) { this.a[0] = q; }', 'new A(x).a[0]', 2],
    [
      'a: array<f32, 4>; constructor(q: f32) { for (let i = 0; i < 4; i++) { this.a[i] = q; } }',
      'new A(x).a[3]',
      2,
    ],
    ['a: vec3; constructor(q: f32) { this.a.x = q; this.a = vec3(q); }', 'new A(x).a.x', 2],
    ['t: f32 = this.a * 2.; constructor(public a: f32) {}', 'new A(x).t', 4],
  ])('keeps its value: %s', (members, value, want) => {
    const { compiler, result } = bothHalves(program(members, value));
    expect(compiler).toEqual([]);
    expect(result.eval('t', [2])).toBe(want);
  });
});

describe('which object a construction sets (change 0098, amendment 3)', () => {
  const C = 'class C { a: f32; constructor(q: f32) { this.a = q; } }';
  const BASE = 'a: f32; t: f32; constructor() { this.t = this.a > 0. ? 1. : 5.; }';

  it.each([
    [
      'another class sets a field of the same name',
      program(
        'a: f32; t: f32; constructor(q: f32) { const c = new C(q); this.t = this.a > 0. ? 1. : c.a; }',
        'new A(x).t',
        C,
      ),
      2,
    ],
    [
      'only a class beside it sets the field',
      program(
        BASE,
        'new D().t',
        'class D extends A { d: f32 = 1.; }\nclass E extends A { constructor() { super(); this.a = 2.; } }',
      ),
      5,
    ],
    [
      'a method runs often after the value',
      program(
        `n: f32 = 0.; a: f32; t: f32; constructor(q: f32) { this.k(); this.a = q; ${'this.k(); '.repeat(70)}this.t = this.a; } k(): void { this.n += 1.; }`,
        'new A(x).t',
      ),
      2,
    ],
  ])('takes the read where %s', (_, source, want) => {
    takesAsTypeScript(source, 't', [2], want);
  });

  it.each([
    [
      'a: vec3; t: f32; constructor(q: f32) { this.a.x = q; this.t = this.a.y; this.a = vec3(q); }',
      'new A(x).t',
    ],
    [
      'a: f32 | null; t: f32; constructor(q: f32) { this.t = this.a === null ? 7. : 8.; this.a = q; }',
      'new A(x).t',
    ],
  ])('refuses the read after a write to a part, and of null: %s', (members, value) => {
    bothRefuse(program(members, value), 'TS8035', says());
  });

  it('refuses the read in the base for the class that sets the field below', () => {
    const below = 'class E extends A { constructor() { super(); this.a = 2.; } }';
    bothRefuse(program(BASE, 'new E().t', below), 'TS8035', says());
  });
});
