import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const mixin = (name: string, body: string): string =>
  `function ${name}<T extends Ctor<A>>(Base: T) { return class extends Base { ${body} }; }`;

const program = (classes: readonly string[], value: string): string =>
  `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
${classes.join('\n')}
export function t(x: f32): f32 { return ${value}; }`;

const GIVEN = 'class A { b: f32; constructor(q: f32) { this.b = q; } v(): f32 { return 1.; } }';
const INITIAL = 'class A { b: f32 = 3.; v(): f32 { return 1.; } }';
const CALLS =
  'class A { t: f32; constructor(q: f32) { this.t = this.v() + q; } v(): f32 { return 1.; } }';
const PASSES = 'constructor(q: f32) { super(q); }';

describe('the field initializers of a mixin (#3222)', () => {
  it.each([
    ['a field declared again', [GIVEN, mixin('M', 'override b: f32 = 6.;')], '', '.b', 6],
    [
      'the same, under a constructor',
      [GIVEN, mixin('M', 'override b: f32 = 6.;')],
      PASSES,
      '.b',
      6,
    ],
    ['a read of the base', [GIVEN, mixin('M', 'c: f32 = this.b * 2.;')], '', '.c', 4],
    [
      'the same, under a constructor',
      [GIVEN, mixin('M', 'c: f32 = this.b * 2.;')],
      PASSES,
      '.c',
      4,
    ],
    [
      'a value that the class replaces',
      [GIVEN, mixin('M', 'override b: f32 = 6.; c: f32 = this.b * 2.;')],
      'override b: f32 = 7.;',
      '.c',
      12,
    ],
    [
      'a method that reads what is set',
      [GIVEN, mixin('M', 'c: f32 = 5.;')],
      'd: f32 = this.c; e: f32 = this.v(); override v(): f32 { return this.c + this.d; }',
      '.e',
      10,
    ],
  ] as const)('run after the constructor of the base: %s', (_, classes, body, read, want) => {
    const source = program([...classes, `class D extends M(A) { ${body} }`], `new D(x)${read}`);
    takesAsTypeScript(source, 't', [2], want);
  });

  it('run before the fields of the class', () => {
    const early = (base: string, given: string): string =>
      program(
        [
          base,
          mixin('M', 'c: f32 = this.v();'),
          'class D extends M(A) { m: f32 = 4.; override v(): f32 { return this.m; } }',
        ],
        `new D(${given}).c`,
      );
    const sentence =
      `This reads "m" of an object while the constructor of "M(…)" runs, before "D" gives "m" a ` +
      `value: JavaScript reads undefined there. Move the call out of "M(…)", to the constructor of ` +
      `"D" after "super(...)", or declare "m" in "M(…)".`;
    bothRefuse(early(INITIAL, ''), 'TS8035', sentence);
    bothRefuse(early(GIVEN, 'x'), 'TS8035', sentence);
  });
});

describe('a field that a mixin declares again with no value (#3222)', () => {
  const again = (own: string, base: string): string =>
    `"${own}" declares "b" again with no value, so JavaScript sets the field to undefined after the ` +
    `constructor of "${base}" ran. To keep the value of "${base}", remove this declaration or write ` +
    `"declare" before it. To replace it, give "b" a value here or in the constructor of "${own}".`;

  it.each([
    ['a base', [mixin('M', 'b!: f32;')], 'M(A)', again('M(…)', 'A')],
    [
      'a mixin',
      [mixin('M', 'override b: f32 = 6.;'), mixin('N', 'b!: f32;')],
      'N(M(A))',
      again('N(…)', 'M(…)'),
    ],
  ])('is refused over the value of %s', (_, mixins, applied, sentence) => {
    for (const [base, given] of [
      [INITIAL, ''],
      [GIVEN, 'x'],
    ] as const) {
      const { compiler, editor } = bothHalves(
        program([base, ...mixins, `class D extends ${applied} {}`], `new D(${given}).b`),
      );
      expect(compiler).toEqual([`typeshade TS8035: ${sentence}`]);
      expect(editor).toContain(`typeshade TS8035: ${sentence}`);
    }
  });

  it('is taken where the class gives it a value', () => {
    for (const body of [
      'override b: f32 = 7.;',
      'constructor(q: f32) { super(q); this.b = 7.; }',
    ]) {
      const { compiler, result } = bothHalves(
        program([GIVEN, mixin('M', 'b!: f32;'), `class D extends M(A) { ${body} }`], 'new D(x).b'),
      );
      expect(compiler).toEqual([]);
      expect(result.eval('t', [2])).toBe(7);
    }
  });
});

describe('a mixin that a base constructor reaches (#3222)', () => {
  it('has no private method and no field yet', () => {
    bothRefuse(
      program(
        [
          CALLS,
          mixin('M', '#p(): f32 { return 4.; } override v(): f32 { return this.#p(); }'),
          'class D extends M(A) {}',
        ],
        'new D(x).t',
      ),
      'TS8035',
      `This reaches "#p" of an object while the constructor of "A" runs, before "M(…)" gives the ` +
        `object its private members: JavaScript throws a TypeError there. Move the call out of "A", ` +
        `to the constructor of "M(…)" after "super(...)".`,
    );
    bothRefuse(
      program(
        [
          CALLS,
          mixin('M', 'm: f32 = 4.;'),
          'class D extends M(A) { override v(): f32 { return id(this).m; } }',
          'function id(o: D): D { return o; }',
        ],
        'new D(x).t',
      ),
      'TS8035',
      `This reads "m" of an object while the constructor of "A" runs, before "M(…)" gives "m" a ` +
        `value: JavaScript reads undefined there. Move the call out of "A", to the constructor of ` +
        `"M(…)" after "super(...)", or declare "m" in "A".`,
    );
  });
});

describe('a module variable that keeps an object under construction (#3222)', () => {
  const kept = (body: string, declared = ''): string => `"use typeshade";
class A {
  t: f32 = 0.;
  constructor(public a: f32) { this.t = this.v(); }
  v(): f32 { return this.a; }
}
let g: B;
class B extends A { b: f32 = 5.; override v(): f32 { g = { ...this }; return 1.; } }
${declared}
export function t(x: f32): f32 { ${body} }`;
  const reads =
    `This reads "b" of an object while the constructor of "A" runs, before "B" gives "b" a value: ` +
    `JavaScript reads undefined there. Move the call out of "A", to the constructor of "B" after ` +
    `"super(...)", or declare "b" in "A".`;

  it.each([
    ['const o = new B(x); return g.b;', ''],
    ['return new B(x).t + g.b;', ''],
    ['const o = new B(x); return rd();', 'function rd(): f32 { return g.b; }'],
    ['mk(x); return g.b;', 'function mk(x: f32): void { const o = new B(x); }'],
    ['const o = new B(x); g = new B(9.); const q = new B(x); return g.b;', ''],
    ['g = new B(9.); if (x > 1.) { const o = new B(x); } return g.b;', ''],
    [
      'let s = 0.; for (let i = 0; i < 2; i++) { const o = new B(x); s += g.b; g = o; } return s;',
      '',
    ],
  ])('refuses the read of its unset field: %s', (body, declared) => {
    bothRefuse(kept(body, declared), 'TS8035', reads);
  });

  it('says that the variable holds the object as it was, where it was given "this"', () => {
    bothRefuse(
      kept('const o = new B(x); return g.b;').replace('{ ...this }', 'this'),
      'TS8035',
      `This reads "b" of the object that "g" was given before its constructor gave "b" a value. ` +
        `"g" holds the object as it was then, which is not supported yet. Assign "g" after the ` +
        `construction.`,
    );
    const atZero = kept('const o = new B(x); return g.b;')
      .replace('{ ...this }', 'this')
      .replace('b: f32 = 5.', 'b: f32 = 0.');
    takesAsTypeScript(atZero, 't', [2], 0);
  });

  it('takes the other reads', () => {
    takesAsTypeScript(kept('const o = new B(x); return g.a;'), 't', [2], 2);
    takesAsTypeScript(kept('const o = new B(x); g.b = 3.; return g.b;'), 't', [2], 3);
    takesAsTypeScript(kept('g = new B(x); return g.b;'), 't', [2], 5);
    takesAsTypeScript(kept('const o = new B(x); g = new B(9.); return g.b;'), 't', [2], 5);
  });
});

describe('one mixin applied twice in a chain (#3222)', () => {
  it('gives the fields of each application at its own step', () => {
    const source = program(
      [
        'class A { a: f32 = 1.; }',
        mixin('M', 'm: f32 = 4.;'),
        'class D extends M(A) { d: f32; constructor() { super(); this.d = this.m; } }',
        'class E extends M(D) {}',
      ],
      'new E().d',
    );
    takesAsTypeScript(source, 't', [2], 4);
  });
});
