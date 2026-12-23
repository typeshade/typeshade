import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const inside = (body: string): string =>
  `"use typeshade"\nexport function g(x: f32): f32 {\n  ${body}\n}\n`;

const sentence = (name: string, text: string): string =>
  `The default for "b" of "${name}" is "${text}", and a default of a local function is read in the ` +
  "module's scope, where it cannot read a local of the enclosing function: not supported yet. " +
  'Pass the argument at each call that omits "b".';

describe('a default of a local function that reads a local (OD-9, OD-13, surface §14)', () => {
  const k = 'const k = x + 1.; function f(a: f32, b: f32 = k): f32 { return a + b; }';
  const h =
    'function h(): f32 { return 1.; } function f(a: f32, b: f32 = h()): f32 { return a + b; }';

  it('compiles where every call passes the argument', () => {
    expect(bothTake(inside(`${k} return f(x, 3.);`)).result.eval('g', [1])).toBe(4);
    expect(bothTake(inside(`${h} return f(x, 3.);`)).result.eval('g', [1])).toBe(4);
  });

  it('compiles a default of a later constant where every call passes the argument', () => {
    const source = inside(
      'function f(a: f32, b: f32 = k2): f32 { return a + b; } const k2 = 1.; return f(x, 3.);',
    );
    expect(bothTake(source).result.eval('g', [1])).toBe(4);
  });

  it('refuses once, at the default, where a call omits it', () => {
    bothRefuse(inside(`${k} return f(x) + f(x);`), 'TS8099', sentence('f', 'k'));
    bothRefuse(inside(`${h} return f(x);`), 'TS8099', sentence('f', 'h()'));
  });
});

describe('a default that names a local and a declaration of the module alike (issue 2644, Rule 8.17)', () => {
  const beside = (top: string, body: string): string =>
    `"use typeshade";\n${top}\nexport function g(x: f32): f32 {\n${body}\n}\n`;
  const K = 'const k = 5.;';
  const f = 'const f = (a: f32, b: f32 = k): f32 => a * b;\n';

  const REFUSED: readonly (readonly [string, string, string, string])[] = [
    ['a const', K, `let k = 1.;\nk += x;\n${f}return f(2.);`, 'k'],
    ['a module variable', 'let k: f32 = 5.;', `const k = x;\n${f}return f(2.);`, 'k'],
    [
      'a parameter of the enclosing function',
      'const x = 5.;',
      'const f = (a: f32, b: f32 = x): f32 => a * b;\nreturn f(2.);',
      'x',
    ],
    [
      'a function',
      'function k(): f32 { return 5.; }',
      'const k = (): f32 => x;\nconst f = (a: f32, b: f32 = k()): f32 => a * b;\nreturn f(2.);',
      'k()',
    ],
    [
      'a generic local function',
      K,
      'const k = x;\nconst f = <T>(a: T, b: f32 = k): f32 => b;\nreturn f(2.);',
      'k',
    ],
    [
      'a function inside a local function',
      K,
      `const k = x;\nconst o = (v: f32): f32 => {\n${f}return f(v);\n};\nreturn o(2.);`,
      'k',
    ],
    [
      'a method of an object literal',
      K,
      'const k = x;\nconst o = { a: 1., f(a: f32, b: f32 = k): f32 { return a * b; } };\nreturn o.f(2.);',
      'k',
    ],
  ];
  for (const [name, top, body, text] of REFUSED) {
    it(`refuses the default of ${name}, and does not read the module`, () => {
      bothRefuse(beside(top, body), 'TS8099', sentence('f', text));
    });
  }

  const TAKEN: readonly (readonly [string, number, string, string])[] = [
    ['a call that passes the argument', 7, K, `let k = 1.;\nk += x;\n${f}return f(2., k);`],
    ['a default that reads the module', 10, K, `${f}return f(2.);`],
    [
      'a local of the name in a block beside the default',
      15,
      K,
      `${f}{ const k = 3.; return f(k); }`,
    ],
    [
      'a method of a class, called where a local has the name',
      12.5,
      `${K}\nclass C { m(a: f32, b: f32 = k): f32 { return a * b; } }`,
      'const k = x;\nreturn new C().m(k);',
    ],
  ];
  for (const [name, want, top, body] of TAKEN) {
    it(`takes ${name}, with the value TypeScript gives`, () => {
      takesAsTypeScript(beside(top, body), 'g', [2.5], want);
    });
  }
});
