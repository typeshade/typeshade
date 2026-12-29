// Verifies: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves as bothHalvesOf, bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type F2 = (a: f32, b: f32) => f32;
`;

const zero = '(a: f32, b: f32) => 0.';

const POSITIONS: Record<string, (x: string, w: string) => string> = {
  return: (x, w) => `function pf(): ${w} { return ${x}; }`,
  'arrow body': (x, w) => `const pf = (): ${w} => ${x};`,
  declaration: (x, w) => `function pf(): ${w} { const s: ${w} = ${x}; return s; }`,
  assignment: (x, w) => `function pf(): ${w} { let s: ${w}; s = ${x}; return s; }`,
  field: (x, w) =>
    `interface O { g: ${w} }\nfunction pf(): ${w} { const o: O = { g: ${x} }; return o.g; }`,
  'field write': (x, w) =>
    `interface O { g: ${w} }\n` +
    `function pf(): ${w} { const o: O = { g: ${zero} }; o.g = ${x}; return o.g; }`,
  argument: (x, w) =>
    `function u(v: ${w}): ${w} { return v; }\nfunction pf(): ${w} { return u(${x}); }`,
  'constructor argument': (x, w) =>
    `class K { g: ${w}; constructor(g: ${w}) { this.g = g; } }\n` +
    `function pf(): ${w} { return new K(${x}).g; }`,
  'array element': (x, w) =>
    `function pf(): ${w} { const a: array<F2, 2> = [${x}, ${zero}]; return a[0]; }`,
  'ternary arm': (x, w) => `function pf(): ${w} { return 1. > 0. ? ${x} : ${zero}; }`,
  '?? right side': (x, w) =>
    `function none(): F2 | undefined { return undefined; }\n` +
    `function pf(): ${w} { return none() ?? ${x}; }`,
  'named first': (x, w) => `function pf(): ${w} { const q = ${x}; return q; }`,
};

const PARAMETERS = ['argument', 'constructor argument'];

function program(declarations: string, wanted: string): string {
  const read =
    wanted === 'F2'
      ? `const v: F2 = pf();\n  return v(k, 2.);`
      : `const d: F2 = ${zero};\n  const v = pf() ?? d;\n` +
        `  return v(k, 2.) + (pf() !== undefined ? 100. : 0.);`;
  return `${HEAD}${declarations}\nexport function t(k: f32): f32 {\n  ${read}\n}`;
}

function runs(source: string): void {
  const want = typescriptValue(source, 't', [3]);
  const { result } = takesAsTypeScript(source, 't', [3], want);
  expect(result.wgsl).not.toMatch(/_opt_fn_\w+\(0u\)/);
}

const VALUES: [string, string, string][] = [
  ['a function of fewer parameters', 'function f(a: f32): f32 { return a + 1.; }', 'f'],
  ['an optional parameter', 'function f(a?: f32): f32 { return (a ?? 3.) + 1.; }', 'f'],
  ['a generic function', 'function f<T>(a: T): T { return a; }', 'f'],
  ['a function of the same type', 'function f(a: f32, b: f32): f32 { return a * b; }', 'f'],
];

describe('a function value where a function type or an optional of one is wanted', () => {
  for (const [what, declaration, name] of VALUES) {
    for (const wanted of ['F2', 'F2 | undefined']) {
      const positions = Object.keys(POSITIONS).filter(
        (at) =>
          !(what === 'a generic function' && at === 'named first') &&
          !(what === 'an optional parameter' && wanted === 'F2' && PARAMETERS.includes(at)),
      );
      it.each(positions)(`${what} as ${wanted}: %s`, (at) => {
        runs(program(`${declaration}\n${POSITIONS[at]!(name, wanted)}`, wanted));
      });
    }
  }

  it.each([
    'function pf(): F2 | null { return f; }',
    'function pf(): F2 | null | undefined { return f; }',
    'function pf(): F2 | undefined { return (a: f32) => a + 3.; }',
    'function pf(): F2 | undefined { return (a) => { return a + 3.; }; }',
    'function pf(): F2 | undefined { return () => 7.; }',
    'function pf(): F2 | undefined { return function (a: f32) { return a + 3.; }; }',
    'function pf(): F2 | undefined { return 1. > 0. ? f : undefined; }',
    'function pf(): F2 | undefined { return 1. > 0. ? f : h; }',
    'class C { static s(a?: f32): f32 { return (a ?? 0.) + 1.; } }\nfunction pf(): F2 { return C.s; }',
    'class C { static s(a: f32): f32 { return a + 1.; } }\nfunction pf(): F2 | undefined { return C.s; }',
    'namespace N { export function g(a?: f32): f32 { return (a ?? 0.) + 1.; } }\nfunction pf(): F2 { return N.g; }',
    'namespace N { export function g<T>(a: T): T { return a; } }\nfunction pf(): F2 | undefined { return N.g; }',
    'const g = <T,>(a: T): T => a;\nfunction pf(): F2 | undefined { return g; }',
    'function pf(): F2 { const n = 2.; const g = (a?: f32): f32 => (a ?? 0.) + n; return g; }',
    'function pf(): F2 { const n = 2.; const g = (a: f32) => a + n; return g; }',
    'function o(a?: f32, b?: f32, c?: f32): f32 { return (a ?? 0.) + (b ?? 0.) + (c ?? 7.); }\nfunction pf(): F2 { return o; }',
    'function o(a: f32, b: f32 = 2., c: f32 = 4.): f32 { return a + b + c; }\nfunction pf(): F2 { return o; }',
    'class K { g: F2 | undefined = f; }\nfunction pf(): F2 | undefined { return new K().g; }',
    'class K { static g: F2 = f; }\nfunction pf(): F2 { return K.g; }',
    'function u(v: F2 | undefined = f): F2 | undefined { return v; }\nfunction pf(): F2 | undefined { return u(); }',
    'function u(v: F2 | undefined = h): F2 | undefined { return v; }\nfunction pf(): F2 | undefined { return u(); }',
  ])('runs: %s', (declarations) => {
    const wanted = declarations.includes('pf(): F2 {') ? 'F2' : 'F2 | undefined';
    const shared = `function f(a: f32): f32 { return a + 1.; }\nfunction h(a: f32, b: f32): f32 { return a * b; }`;
    runs(program(`${shared}\n${declarations}`, wanted));
  });

  it.each([
    [
      'a result that may be absent',
      `type G = (a: f32) => f32 | undefined;\nfunction f(a: f32): f32 { return a; }\n` +
        `function pf(): G { return f; }\n` +
        `export function t(k: f32): f32 { return pf()(k) ?? 0.; }`,
    ],
    [
      'a held value whose result may be absent',
      `type G = (a: f32) => f32 | undefined;\ntype F1 = (a: f32) => f32;\n` +
        `function pf(): G { const h: F1 = (x) => x; return h; }\n` +
        `export function t(k: f32): f32 { return pf()(k) ?? 0.; }`,
    ],
    [
      'no parameter where the function has an optional one',
      `type F0 = () => f32;\nfunction f(a?: f32): f32 { return a ?? 9.; }\n` +
        `function pf(): F0 { return f; }\nexport function t(k: f32): f32 { return pf()(); }`,
    ],
    [
      'fewer parameters than the function has defaults for',
      `type F1 = (a: f32) => f32;\nfunction f(a: f32, b: f32 = 2.): f32 { return a + b; }\n` +
        `function pf(): F1 { return f; }\nexport function t(k: f32): f32 { return pf()(k); }`,
    ],
    [
      'a result that the wanted type drops',
      `type FV = (a: f32) => void;\nfunction f(a: f32): f32 { return a; }\n` +
        `function pf(): FV { return f; }\nexport function t(k: f32): f32 { pf()(k); return k; }`,
    ],
    [
      'a parameter that takes fewer than the function has defaults for',
      `type F1 = (a: f32) => f32;\nfunction f(a: f32, b: f32 = 2.): f32 { return a + b; }\n` +
        `function u(g: F1, k: f32): f32 { return g(k); }\n` +
        `export function t(k: f32): f32 { return u(f, k); }`,
    ],
  ])('runs with %s', (_, body) => {
    runs(`${HEAD}${body}`);
  });
});

const T2 = '(p1: f32, p2: f32) => f32';

const refused = (declarations: string): string => program(declarations, 'F2');

function compilerAndEditorSay(source: string, code: string, sentence: string): void {
  expect(() => bothRefuse(source, code, sentence)).not.toThrow();
}

describe('a function value that does not fit is refused', () => {
  it.each([
    [
      'three parameters',
      'function o(a: f32, b: f32, c: f32): f32 { return a; }',
      '(p1: f32, p2: f32, p3: f32) => f32',
    ],
    ['a void result', 'function o(a: f32, b: f32): void {}', '(p1: f32, p2: f32) => void'],
    [
      'an i32 parameter',
      'function o(a: i32, b: f32): f32 { return b; }',
      '(p1: i32, p2: f32) => f32',
    ],
    ['an i32 result', 'function o(a: f32, b: f32): i32 { return 1; }', '(p1: f32, p2: f32) => i32'],
  ])('%s, returned', (_, declaration, got) => {
    for (const wanted of ['F2', 'F2 | undefined']) {
      const source = program(`${declaration}\nfunction pf(): ${wanted} { return o; }`, wanted);
      const written = wanted === 'F2' ? T2 : `${T2} | undefined`;
      const sentence = `Function "pf" return type mismatch: declared ${written}, got ${got}.`;
      const said = bothHalvesOf(source);
      expect(said.compiler).toEqual([`typeshade TS8003: ${sentence}`]);
      expect(said.editor).toContain(`typeshade TS8003: ${sentence}`);
    }
  });

  it.each([
    [
      'an optional of another function type',
      'type F1 = (a: f32) => f32;\nfunction a(): F1 | undefined { return undefined; }\n' +
        'function pf(): F2 { const q: F2 | undefined = a(); return q!; }',
      'A value of type ((p1: f32) => f32) | undefined as ((p1: f32, p2: f32) => f32) | ' +
        'undefined is not supported yet: name the value "it", write ' +
        '"const z: (p1: f32) => f32 = it ?? f" with any function "f" of that type, and then ' +
        '"it === undefined ? undefined : " before an arrow function of the wanted type that ' +
        'calls "z".',
    ],
    [
      'a type with an optional parameter',
      'type FO = (a?: f32) => f32;\nfunction a(): FO { return (x?: f32) => 5.; }\n' +
        'function pf(): F2 { return a(); }',
      `A value of type (p1?: f32) => f32 as ${T2} is not supported yet: write an arrow ` +
        'function of the wanted type that calls it.',
    ],
  ])('%s is not supported yet', (_, declarations, sentence) => {
    const said = bothHalvesOf(refused(declarations));
    expect(said.compiler).toContain(`typeshade TS8099: ${sentence}`);
    expect(said.editor).toContain(`typeshade TS8099: ${sentence}`);
  });

  it.each(['(a: f32) => a + 1.', 'function (a: f32, b: f32) { return a; }', 'gen'])(
    'a default that would have to be made is not supported yet: %s',
    (value) => {
      const source = program(
        `function gen<T>(a: T): T { return a; }\n` +
          `function u(v: F2 | undefined = ${value}): F2 | undefined { return v; }\n` +
          `function pf(): F2 { return u()!; }`,
        'F2',
      );
      compilerAndEditorSay(
        source,
        'TS8099',
        'The default for "v" is a function written there, or a generic one, which is not ' +
          'supported yet: name a function of the file that is not generic, or declare ' +
          '"v: F2 | undefined = undefined" and take the value in the body with "??".',
      );
    },
  );

  it('a constant of the file with an optional function type is not supported yet', () => {
    const source = refused(
      'function f(a: f32): f32 { return a + 1.; }\nconst g: F2 | undefined = f;\n' +
        'function pf(): F2 { return (a: f32, b: f32) => 0.; }',
    );
    compilerAndEditorSay(
      source,
      'TS8099',
      `A constant of the file with the type ${T2} | undefined is not supported yet: ` +
        `declare it with the function type alone, or declare it in the function that reads it.`,
    );
  });
});
