// Verifies: Rule 7.10, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let count: f32 = 0.;
let G: f32 = 1.;
type NU = f32 | bool | undefined;
function side(): f32 { count += 1.; return 30.; }
function bump(): f32 { G += 100.; return 1.; }
function above(k: f32): f32 | undefined { return k > 1. ? k : undefined; }
function num(n: f32 | bool): f32 { return typeof n === "number" ? 10. + n : n ? 3. : 6.; }
`;
const program = (declared: string, value: string): string =>
  `${HEAD}${declared}
export function t(x: f32): f32 {
  count = 0.; G = 7.;
  const o = above(-1.); const p = above(x);
  ${value}
}
`;
const gives = (declared: string, value: string, want: number) =>
  takesAsTypeScript(program(declared, value), 't', [3], want);

const ARGUMENTS: ReadonlyArray<readonly [string, number]> = [
  ['', 5],
  ['undefined', 5],
  ['o', 5],
  ['p', 3],
  ['above(-x)', 5],
  ['above(x)', 3],
  ['x > 2. ? undefined : 4.', 5],
  ['o ?? p', 3],
  ['x', 3],
];

describe('a parameter whose type holds undefined takes its default for an undefined argument', () => {
  const read = 'return a ?? 2.;';
  const kinds: ReadonlyArray<readonly [string, string, (argument: string) => string]> = [
    ['a function', `function m(a: f32 | undefined = 5.): f32 { ${read} }`, (a) => `m(${a})`],
    [
      'a method',
      `class K { m(a: f32 | undefined = 5.): f32 { ${read} } }`,
      (a) => `new K().m(${a})`,
    ],
    [
      'a static method',
      `class K { static m(a: f32 | undefined = 5.): f32 { ${read} } }`,
      (a) => `K.m(${a})`,
    ],
    [
      'a constructor',
      `class K { r: f32; constructor(a: f32 | undefined = 5.) { this.r = a ?? 2.; } }`,
      (a) => `new K(${a}).r`,
    ],
    [
      'a function constant',
      `function k(a: f32 | undefined = 5.): f32 { ${read} }\nconst m = k;`,
      (a) => `m(${a})`,
    ],
    [
      'a generic function',
      `function g<T>(y: T, a: f32 | undefined = 5.): f32 { ${read} }`,
      (a) => (a === '' ? 'g(x)' : `g(x, ${a})`),
    ],
  ];
  for (const [kind, declared, call] of kinds)
    it.each(ARGUMENTS)(`${kind}, given "%s"`, (argument, want) => {
      gives(declared, `return ${call(argument)};`, want);
    });

  it.each(ARGUMENTS)('a local function and an arrow, given "%s"', (argument, want) => {
    const value = `function m(a: f32 | undefined = 5.): f32 { ${read} }
  const n = (a: f32 | undefined = 5.): f32 => a ?? 2.;
  return m(${argument}) * 10. + n(${argument});`;
    gives('', value, want * 11);
  });

  it('keeps a null, and takes the default only for undefined', () => {
    const declared =
      'function m(a: f32 | null | undefined = 5.): f32 { return a === null ? 3. : a ?? 2.; }';
    gives(
      declared,
      'const v: f32 | null = null; return m(v) + m(null) * 10. + m(o) * 100. + m() * 1000.;',
      5533,
    );
  });

  it.each([
    ['a vector', 'a: vec2 | undefined = vec2(5., 6.)', 'vec2(x, 1.)', '(a ?? vec2(2., 2.)).x'],
    ['a class', 'a: C | undefined = made()', 'held(x)', 'a?.v ?? 2.'],
    ['a named union', 'a: N | undefined = 5.', 'x', 'a === undefined ? 2. : num(a)'],
    ['a flat union', 'a: NU = 5.', 'x', 'a === undefined ? 2. : num(a)'],
  ])('%s', (_, parameter, there, read) => {
    const want = parameter.includes('5.') && read.includes('num') ? [15, 13] : [5, 3];
    const value = `const w = ${there}; const e = new E(); if (x > 1.) { e.w = ${there}; }
  const n = new E();
  return m(undefined) + m(n.w) * 100. + m(e.w) * 10000. + m(w) * 1000000.;`;
    const source = program(
      `type N = f32 | bool;
class C { v: f32 = 5.; }
function made(): C { return new C(); }
function held(x: f32): C { const c = new C(); c.v = x; return c; }
class E { w: ${/: (.*) =/.exec(parameter)![1]!}; }
function m(${parameter}): f32 { return ${read}; }`,
      value,
    );
    const answer = want[0]! * 101 + want[1]! * 1010000;
    takesAsTypeScript(source, 't', [3], answer, [], {
      vec2: (x: number, y: number) => ({ x, y }),
    });
  });

  it('keeps the value inside the union that is absent in an optional', () => {
    const declared = `function m(a: NU = 5.): f32 { return a === undefined ? 2. : num(a); }
function through(a?: NU): f32 { return m(a); }`;
    gives(declared, 'const u: NU = undefined; return through(u) + through() * 100.;', 1515);
  });

  it('runs a default with an effect only for an undefined argument', () => {
    const declared = 'function m(a: f32 | undefined = side()): f32 { return a ?? 2.; }';
    gives(declared, 'return m(o) + m(p) * 100. + m() * 10000. + count * 1000000.;', 2300330);
  });

  it('calls the default of a value that is no name only for undefined', () => {
    const declared = `function m(a: f32 | undefined = side()): f32 { return a ?? 2.; }`;
    gives(declared, 'return m(above(x)) + m(above(-x)) * 100. + count * 10000.;', 13003);
    const loop = `let r = 0.; for (let i = 0; i < 2 && m(above(x)) > 0.; i++) { r += 1.; } return r + count * 1000.;`;
    gives(declared, loop, 2);
  });

  it('runs the arguments in the written order around a default', () => {
    const declared = `function m(k: f32, a: f32 | undefined = G): f32 { return (a ?? 2.) + k * 1000.; }
function step(d: f32): f32 { G += d; return d; }`;
    gives(declared, 'return m(step(1.), above(-x)) + G * 100000.;', 801008);
  });

  it('reads a default after a later argument for a value that is no name', () => {
    const declared = `function m(a: f32 | undefined = G, k: f32 = 0.): f32 { return (a ?? 2.) + k * 1000.; }
class E { w: f32 | undefined; }`;
    const value = `const e = new E(); const f = new E(); f.w = x;
  return m(e.w, bump()) + m(f.w, bump()) * 10000.;`;
    gives(declared, value, 10031107);
  });

  it('reads an undefined written as the default as no default', () => {
    const declared = 'function m(a: f32 | undefined = undefined): f32 { return a ?? 2.; }';
    gives(declared, 'return m(o) + m(p) * 100. + m() * 10000.;', 20302);
  });

  it('keeps the hover of the parameter', () => {
    const source = program(
      'function m(a: f32 | undefined = 5.): f32 { return a ?? 2.; }',
      'return m();',
    );
    expect(bothTake(source).hover('a ?? 2.')).toContain('a: f32 | undefined');
  });
});

const KEPT = (a: string): string =>
  `"A.m" runs "B.m" for a "B", which takes ${a} as "a", unlike the one it is called as. This is ` +
  'not supported yet: write both alike, or call it on a value typed "B" (Rule 8.9).';

describe('a default that depends on the order of the arguments', () => {
  const declared = `class J { z: f32 = 1.; m(a: f32 | undefined = G, k: f32 = 0.): f32 { return (a ?? 2.) + k * 1000.; } }
function sg(): f32 { G = 50.; return 1.; }
function by(x: f32): f32 | undefined { return x > 9. ? x : undefined; }
class E { w: f32 | undefined; }`;

  it.each([
    ['a value that is no name', 'return new J().m(by(x), sg());'],
    ['a name', 'return new J().m(o, sg());'],
  ])('runs after a later argument beside a receiver, for %s', (_, value) => {
    gives(declared, value, 1050);
  });

  it('runs after a later argument for a default of a plain type beside a receiver', () => {
    gives(
      `class K { m(a: f32 = G, k: f32 = 0.): f32 { return a + k; } }
function up(): f32 { G += 10.; return 0.; }
class E { w: f32 | undefined; }`,
      'const e = new E(); const v = e.w; return new K().m(v, up());',
      17,
    );
  });

  it('runs before the arguments are passed where an object among them is written', () => {
    const source = program(
      `let ga: array<f32, 2> = [1., 2.];
function wr(k: f32): f32 { ga[0] = 4.; return k; }
function ge(): array<f32, 2> { return ga; }
function m(a: f32 | undefined = wr(3.), l: array<f32, 2>): f32 { return l[0] + (a ?? 0.) * 10.; }`,
      'return m(o, ge());',
    );
    takesAsTypeScript(source, 't', [3], 34);
  });

  it('takes a value whose type has no undefined in a loop beside an effect', () => {
    gives(
      `function m(a: f32 | null | undefined = G, k: f32 = 0.): f32 { return a === null ? 2. : (a ?? 0.) + k; }
function nul(x: f32): f32 | null { return x > 9. ? x : null; }`,
      'let r = 0.; let i = 0; while (m(nul(x), bump()) > 0. && i < 2) { i++; r += 1.; } return r + G * 1000.;',
      307002,
    );
  });

  it('is accepted beside a receiver where they share nothing', () => {
    gives(
      `class J { z: f32 = 1.; m(a: f32 | undefined = 5., k: f32 = 0.): f32 { return (a ?? 2.) + k * 1000.; } }
function sg(): f32 { G = 50.; return 1.; }`,
      'return new J().m(o, sg());',
      1005,
    );
  });

  it('is accepted where the default only builds an object of its own', () => {
    const source = program(
      `class C { v: f32 = 5.; }
class E { c: C | undefined; }
function sc(e: E): f32 { e.c = new C(); return 1.; }
function m(a: C | undefined = new C(), k: f32 = 0.): f32 { return (a?.v ?? 2.) * 10. + k; }`,
      `const e = new E(); let r = 0.; let i = 0;
  while (m(e.c, sc(e)) > -1. && i < 2) { i++; r += 1.; }
  return r;`,
    );
    takesAsTypeScript(source, 't', [3], 2);
  });

  it('reads a value moved before the call where a later argument writes it', () => {
    const source = program(
      `class E { w: f32 | undefined; }
function sq(e: E): f32 { e.w = 8.; return 1.; }
function m(a: f32 | undefined = 5., k: f32 = 0.): f32 { return (a ?? 2.) + k * 1000.; }`,
      'const e = new E(); return m(e.w, sq(e));',
    );
    takesAsTypeScript(source, 't', [3], 1005);
  });

  it('reads the default after a later argument for a value inside a union', () => {
    gives(
      `function m(a: NU = G, k: f32 = 0.): f32 { return (a === undefined ? 2. : num(a)) + k * 1000.; }
function through(k: f32, a?: NU): f32 { return m(a, bump()); }`,
      'return through(0.);',
      1117,
    );
  });

  it('keeps a value that is always there beside a receiver', () => {
    gives(
      `class J { z: f32 = 1.; m(a: f32 | undefined = G, k: f32 = 0.): f32 { return (a ?? 2.) + k * 1000.; } }`,
      'return new J().m(x > 1. ? x : 4., bump());',
      1003,
    );
  });
});

describe('a default read through a function value takes an undefined argument', () => {
  it('for a parameter the value requires', () => {
    gives(
      `function m(a: f32 | undefined = 5.): f32 { return a ?? 2.; }
function call(f: (a: f32 | undefined) => f32, v: f32 | undefined): f32 { return f(v); }`,
      'return call(m, o) + call(m, p) * 100.;',
      305,
    );
  });

  it('for an argument written at the call through the value', () => {
    gives(
      `function m(a: f32 | undefined = 5.): f32 { return a ?? 2.; }
function call(f: (a: f32 | undefined) => f32, x: f32): f32 { return f(undefined) + f(above(x)) * 100.; }`,
      'return call(m, -x);',
      505,
    );
  });
});

describe('a method picked by the object and a null argument (#3516)', () => {
  const two = (base: string, over: string, call: string, body = 'return a ?? 2.;'): string =>
    program(
      `class A { m(${base}): f32 { ${body} } }
class B extends A { override m(${over}): f32 { ${body} } }
function pick(x: f32): A { return x > 1. ? new B() : new A(); }`,
      call,
    );
  const passNull = 'return pick(x).m(null);';

  it.each([
    ['a default for undefined', 'a: f32 | null = 1.', 'a: f32 | undefined = 7.', 'f32 | undefined'],
    ['an optional parameter', 'a: f32 | null = 1.', 'a?: f32', 'f32 | undefined'],
    ['a plain number', 'a: f32 | null = 1.', 'a: f32 = 7.', 'f32'],
    [
      'both absences in the base',
      'a: f32 | null | undefined = 1.',
      'a: f32 | undefined = 7.',
      'f32 | undefined',
    ],
  ])('is refused where the target has no null: %s', (_, base, over, said) => {
    bothRefuse(two(base, over, passNull), 'TS8099', KEPT(said));
  });

  it('is accepted where the null is never passed', () => {
    const source = two(
      'a: f32 | null = 1.',
      'a: f32 | undefined = 7.',
      'return pick(x).m() * 100. + pick(1.).m();',
    );
    takesAsTypeScript(source, 't', [3], 701);
  });

  it('is accepted for a name that is never null', () => {
    const source = two(
      'a: f32 | null | undefined = 1.',
      'a: f32 | undefined = 7.',
      'const v: f32 | undefined = x > 100. ? 1. : undefined; return pick(x).m(v);',
    );
    takesAsTypeScript(source, 't', [3], 7);
  });

  it('keeps a null passed to a target that takes only null', () => {
    const source = two(
      'a: f32 | null | undefined = 1.',
      'a: f32 | null',
      'return pick(x).m(null) * 100. + pick(1.).m(null);',
    );
    takesAsTypeScript(source, 't', [3], 202);
  });

  it('refuses an undefined for a target that takes only null', () => {
    const source = two('a: f32 | null | undefined = 1.', 'a: f32 | null', 'return pick(x).m(o);');
    bothRefuse(
      source,
      'TS8099',
      '"A.m" runs "B.m" for a "B", which gives an argument another default, unlike the one it ' +
        'is called as. This is not supported yet: write both alike, or call it on a value typed ' +
        '"B" (Rule 8.9).',
    );
  });

  it('gives undefined to a target with a union and no default', () => {
    const body = 'return a === undefined ? 9. : num(a);';
    const source = two('a?: NU', 'a: NU', 'return pick(x).m() * 100. + pick(1.).m(true);', body);
    takesAsTypeScript(source, 't', [3], 903);
  });
});

describe('an object the function writes and takes by default', () => {
  const HEAD_C = `class C { v: f32 = 5.; }`;
  const writes = `function m(c: C | undefined = new C()): f32 { if (c === undefined) { return 700.; } c.v += 1.; return c.v; }`;
  const object = (call: string): string => program(`${HEAD_C}\n${writes}`, call);
  const said = (written: string, remedy: string): string =>
    `"${written}" may be undefined, and "m" writes the object of "c", which takes a default: ` +
    `that is not supported yet. ${remedy}`;
  const inside =
    'Declare "c" as "C | undefined" without the default, and give the absent case a new ' +
    'object inside "m".';

  it('is refused for a value that may be undefined, with a form that works', () => {
    const source = object('const c: C | undefined = x > 1. ? new C() : undefined; return m(c);');
    bothRefuse(source, 'TS8099', said('c', inside));
    const advised = program(
      `${HEAD_C}
function m(c: C | undefined): f32 { if (c === undefined) { const own = new C(); own.v += 1.; return own.v; } c.v += 1.; return c.v; }
class E { c: C | undefined; }`,
      `const e = new E(); const c: C | undefined = x > 1. ? new C() : undefined;
  const r = m(c) + m(e.c) * 100.; return r + (c?.v ?? 0.) * 10000.;`,
    );
    takesAsTypeScript(advised, 't', [3], 60606);
  });

  it('is refused for a written undefined, which may be left out', () => {
    bothRefuse(object('return m(undefined);'), 'TS8099', said('undefined', 'Call "m" without it.'));
  });

  it('is refused for a written undefined before another argument', () => {
    const source = program(
      `${HEAD_C}
function m(c: C | undefined = new C(), k: f32 = 0.): f32 { if (c === undefined) { return k; } c.v += 1.; return c.v; }`,
      'return m(undefined, 2.);',
    );
    bothRefuse(source, 'TS8099', said('undefined', 'Pass a new object that a "let" holds.'));
  });

  it('is accepted for an object that is always there', () => {
    takesAsTypeScript(object('return m(new C());'), 't', [3], 6);
  });

  it('is accepted where the default is undefined', () => {
    const source = program(
      `${HEAD_C}
function m(c: C | undefined = undefined): f32 { if (c === undefined) { return 7.; } c.v += 1.; return c.v; }`,
      'const c: C | undefined = x > 1. ? new C() : undefined; return m(c) * 10. + (c?.v ?? 0.);',
    );
    takesAsTypeScript(source, 't', [3], 66);
  });

  it('holds the object of an omitted argument in a variable', () => {
    const source = program(
      `${HEAD_C}
function made(): C { const c = new C(); c.v = G; return c; }
function m(k: f32, c: C | undefined = made()): f32 { if (c === undefined) { return 9.; } c.v += 1.; return c.v + k * 0.; }`,
      'return m(0.) * 1000. + m(bump());',
    );
    takesAsTypeScript(source, 't', [3], 8108);
    expect(bothTake(source).result.wgsl).not.toContain('&_opt_');
  });
});

describe('an argument that cannot take the default in its place is refused', () => {
  const local = (call: string): string =>
    program(
      '',
      `const k = x + 1.; function m(a: f32 | undefined = k): f32 { return a ?? 2.; } return ${call};`,
    );

  it('when a default of a local function reads a local', () => {
    bothRefuse(
      local('m(o)'),
      'TS8099',
      '"o" may be undefined, and the default of "a" of "m" reads a local of the enclosing ' +
        'function, which a default of a local function cannot do yet. Pass a value that is never ' +
        'undefined: choose it into a "let" before the call.',
    );
    const chosen = program(
      '',
      'const k = x + 1.; function m(a: f32 | undefined = k): f32 { return a ?? 2.; } let v = k; if (o !== undefined) { v = o; } return m(v);',
    );
    takesAsTypeScript(chosen, 't', [3], 4);
  });

  it('when a default of a local function with a union reads a local', () => {
    const source = program(
      '',
      'const k = x + 1.; const u: NU = undefined; function m(a: NU = k): f32 { return a === undefined ? 2. : num(a); } return m(u);',
    );
    bothRefuse(
      source,
      'TS8099',
      '"u" may be undefined, and the default of "a" of "m" reads a local of the enclosing ' +
        'function, which a default of a local function cannot do yet. Pass a value that is never ' +
        'undefined: choose it into a "let" before the call.',
    );
  });

  it('when the default reads what a later argument changes', () => {
    const source = program(
      'function m(a: f32 | undefined = G, k: f32 = 0.): f32 { return (a ?? 2.) + k; }',
      'return m(undefined, bump());',
    );
    bothRefuse(
      source,
      'TS8099',
      'The default of "a" of "m" reads a value that a later argument may change, and it would be ' +
        'read before that argument runs: that is not supported yet (change 0162). Take "bump()" ' +
        'in a const first, in the written order.',
    );
  });
});
