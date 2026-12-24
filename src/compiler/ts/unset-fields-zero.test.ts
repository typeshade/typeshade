import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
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

const READS_LATER =
  `This reads "b" of an object while the constructor of "B" runs, before "D" gives "b" a value: ` +
  `JavaScript reads undefined there. Move the call out of "B", to the constructor of "D" after ` +
  `"super(...)", or declare "b" in "B".`;

describe('a field that one construction of the program sets (change 0098, D7)', () => {
  const TAKES_F =
    'b: f32; constructor(q: f32, f: (o: D) => void) { super(q); f(this); } v(): f32 { return this.b; }';
  const none = 'function none(o: D): void {}';

  it.each([
    'return new D(x, set).s + new D(x, none).s;',
    'return new D(x, none).s + new D(x, set).s;',
  ])('is not the zero for another function that the constructor takes: %s', (body) => {
    bothRefuse(`${program(TAKES_F, body)}\n${none}`, 'TS8035', READS_LATER);
  });

  it.each(['return new D(x).s + new E(x).s;', 'return new E(x).s + new D(x).s;'])(
    'is not the zero for a class below: %s',
    (body) => {
      const below = 'class E extends D { constructor(q: f32) { super(q); this.b = 3.; } }';
      const source = program('b: f32; v(): f32 { return id(this).b; }', body);
      bothRefuse(`${source}\n${below}`, 'TS8035', READS_LATER);
    },
  );

  it('is not null where it holds a value later', () => {
    for (const sets of ['set(this);', '[this.b] = [3.];'])
      bothRefuse(
        program(
          `b: f32 | null; constructor(q: f32) { super(q); ${sets} } v(): f32 { return this.b === null ? 1. : 2.; }`,
        ),
        'TS8035',
        READS_LATER,
      );
  });
});

describe('a write to a part of a field that nothing else sets (change 0098, D7)', () => {
  const bases = {
    'no written constructor': 'class A { s: f32 = 1.; }',
    'a written constructor': 'class A { s: f32; constructor() { this.s = 1.; } }',
  };
  const parts = {
    'an element': ['b: array<f32, 2>;', 'this.b[0] = 3.;', 'b[0]'],
    'a component': ['b: vec3;', 'this.b.x = 3.; this.b.y = this.b.x;', 'b.y'],
    'a member': ['b: P;', 'this.b.x = 3.;', 'b.x'],
    'each element in a loop': [
      'b: array<f32, 4>;',
      'for (let i = 0; i < 4; i++) { this.b[i] = 3.; }',
      'b[2]',
    ],
  } as const;
  const cases = Object.entries(bases).flatMap(([base, a]) =>
    Object.entries(parts).map(([part, [field, writes, read]]) => [
      part,
      base,
      a,
      field,
      writes,
      read,
    ]),
  );

  it.each(cases)('takes %s, over a base with %s', (_part, _base, a, field, writes, read) => {
    const source = `"use typeshade";
type P = { x: f32; y: f32 };
${a}
class D extends A { ${field} constructor() { super(); ${writes} } }
export function t(x: f32): f32 { return new D().${read}; }`;
    expect(bothTake(source).result.eval('t', [2])).toBe(3);
  });
});

describe('a read that reaches one of two objects (#3222)', () => {
  const derived = (body: string, read = 'd.k'): string => `"use typeshade";
class A {
  t: f32 = 0.;
  constructor(public a: f32) { this.t = this.v(); }
  v(): f32 { return this.a; }
}
let g: D;
class D extends A {
  b: f32;
  k: f32 = 0.;
  constructor(q: f32) { super(q); ${body} this.b = 5.; }
  override v(): f32 { g = { ...this }; return 1.; }
}
function pick(a: D, b: D, w: bool): D { if (w) { return a; } return b; }
function rd(o: D): f32 { return o.b; }
export function t(x: f32): f32 { const d = new D(x); return ${read}; }`;
  const through =
    `This reads "b" through "g", which was given the object while the constructor of "A" ran, ` +
    `before "b" had a value. Give "g" the object after its construction.`;

  it.each([
    ['a choice', 'this.k = (q > 5. ? this : g).b;', 'this.k = (q < 5. ? g : this).b;'],
    ['an argument', 'this.k = rd(q > 5. ? this : g);', 'this.k = rd(q < 5. ? g : this);'],
    ['a result', 'this.k = pick(this, g, q > 5.).b;', 'this.k = pick(g, this, q < 5.).b;'],
    [
      'a local',
      'let o: D = { ...g }; if (q > 5.) { o = { ...this }; } this.k = o.b;',
      'let o: D = { ...this }; if (q < 5.) { o = { ...g }; } this.k = o.b;',
    ],
    [
      'a variable that a branch gives again',
      'if (q > 5.) { g = { ...this }; } this.k = g.b;',
      'if (q < 5.) { this.k = 0.; } else { g = { ...this }; } this.k = g.b;',
    ],
  ])('is refused through %s, in both orders', (_, first, second) => {
    bothRefuse(derived(first), 'TS8035', through);
    bothRefuse(derived(second), 'TS8035', through);
  });

  it('is refused after the construction, in both orders', () => {
    for (const body of [
      'if (q > 5.) { g = { ...this }; }',
      'if (q < 5.) { this.k = 0.; } else { g = { ...this }; }',
    ])
      bothRefuse(derived(body, 'g.b'), 'TS8035', through);
  });

  it('is refused through an array, in both orders', () => {
    for (const items of ['{ ...this }, { ...g }', '{ ...g }, { ...this }']) {
      const { compiler, editor } = bothHalves(
        derived(`const xs: array<D, 2> = [${items}]; this.k = xs[i32(q) - 1].b;`),
      );
      expect(compiler).toEqual([`typeshade TS8035: ${through}`]);
      expect(editor).toContain(`typeshade TS8035: ${through}`);
    }
  });

  it('is refused where a write to a part stands before the value', () => {
    const source = `"use typeshade";
type P = { x: f32; y: f32 };
class B { s: f32; constructor(q: f32) { this.s = this.v(); } v(): f32 { return 1.; } }
class D extends B {
  b: P;
  constructor(q: f32) { super(q); this.b.x = 1.; this.b = { x: q, y: q }; }
  override v(): f32 { return id(this).b.y; }
}
function id(o: D): D { return o; }
export function t(x: f32): f32 { return new D(x).s; }`;
    bothRefuse(source, 'TS8035', READS_LATER);
  });
});
