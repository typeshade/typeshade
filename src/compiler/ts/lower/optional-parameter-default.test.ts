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
        'function, which a default of a local function cannot do yet. Write "o ?? k".',
    );
    takesAsTypeScript(local('m(o ?? k)'), 't', [3], 4);
  });

  const object = (call: string): string =>
    program(
      `class C { v: f32 = 5.; }
function m(c: C | undefined = new C()): f32 { if (c === undefined) { return 700.; } c.v += 1.; return c.v; }`,
      call,
    );

  it('when the function writes the object it may take by default', () => {
    bothRefuse(
      object('const c: C | undefined = x > 1. ? new C() : undefined; return m(c);'),
      'TS8099',
      '"c" may be undefined, and "m" writes the object of "c", which takes a default: that is ' +
        'not supported yet. Test it first, "if (c !== undefined)", and call "m" without it in ' +
        'the other branch.',
    );
    takesAsTypeScript(
      object(
        'const c: C | undefined = x > 1. ? new C() : undefined; if (c !== undefined) { return m(c); } return m();',
      ),
      't',
      [3],
      6,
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
