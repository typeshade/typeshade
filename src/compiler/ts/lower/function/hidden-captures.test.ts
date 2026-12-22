// Verifies: Rule 8.18
import { ModuleKind } from 'typescript/sync';
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { withSharedApi } from '../../program/session.js';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (body: string): string => `"use typeshade";\n${body}\n`;

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return exports['f']!();
}

const G = 'function g(h: (p: f32) => f32, k: f32 = 2.): f32 { return h(1.) + k; }\n';
const THREE =
  'function g(h: (p: f32) => f32, k: f32 = 2., m: f32 = 3000.): f32 { return h(1.) + k + m; }\n';
const OPTIONAL = 'function g(h: (p: f32) => f32, k?: f32): f32 { return h(1.) + (k ?? 9.); }\n';
const C = 'let c = 40.; c += 1.; ';
const CD = 'let c = 40.; let d = 7.; c += 1.; d += 1.; ';
const f = (body: string): string => `export function f(): f32 { ${body} }`;

const taken: readonly (readonly [string, string])[] = [
  ['the program of the issue', G + f('return g((p) => p);')],
  ['the default beside a written argument', G + f('return g((p) => p, 7.);')],
  [
    'a parameter between the function and the default',
    'function g(h: (p: f32) => f32, q: f32, k: f32 = 2.): f32 { return h(q) + k; }\n' +
      f('return g((p) => p, 5.);'),
  ],
  [
    'a function after another parameter',
    'function g(q: f32, h: (p: f32) => f32, k: f32 = 2.): f32 { return h(q) + k; }\n' +
      f('return g(1., (p) => p);'),
  ],
  [
    'two functions',
    'function g(h: (p: f32) => f32, i: (p: f32) => f32, k: f32 = 2.): f32 { return h(1.) + i(10.) + k; }\n' +
      f('return g((p) => p, (p) => p * 2.);'),
  ],
  [
    'a named function',
    `function sq(p: f32): f32 { return p * p; }\n${G}${f('return g(sq) + g(sq, 30.);')}`,
  ],
  ['two defaults', THREE + f('return g((p) => p) + g((p) => p, 100.);')],
  ['a function that captures one variable', G + f(`${C}return g((p) => p + c);`)],
  ['a function that captures two variables', G + f(`${CD}return g((p) => p + c * d);`)],
  ['two captures and two defaults', THREE + f(`${CD}return g((p) => p + c * d, 5.);`)],
  ['an optional parameter', OPTIONAL + f('return g((p) => p) + g((p) => p, 100.);')],
  ['an optional parameter and two captures', OPTIONAL + f(`${CD}return g((p) => p + c * d);`)],
  [
    'a function that hands its own function on',
    `${G}function b(h: (p: f32) => f32, m: f32 = 10.): f32 { return g((p) => h(p) * m); }\n` +
      f(`${C}return b((p) => p + c);`),
  ],
  [
    'a generic function',
    'function g<T>(v: T, h: (p: T) => f32, k: f32 = 2.): f32 { return h(v) + k; }\n' +
      f('return g(3., (p) => p * 2.);'),
  ],
  [
    'a function in place of a default function',
    'function g(h: (p: f32) => f32 = (p) => p, k: f32 = 2.): f32 { return h(1.) + k; }\n' +
      f(`${C}return g((p) => p + c);`),
  ],
  [
    'a function of a namespace',
    `namespace N { export ${G.trim()} }\n${f('return N.g((p) => p);')}`,
  ],
  [
    'a method whose default has the name of its function parameter as a type',
    'type h = f32;\nclass K { g(h: (p: f32) => f32, k: f32 = 3. as h): f32 { return h(1.) + k; } }\n' +
      f('return new K().g((p) => p * 2.);'),
  ],
  [
    'a method whose default has that name as a key of a type',
    'class K { g(x: (p: f32) => f32, k: f32 = ({ x: 3., y: 4. } as { x: f32; y: f32 }).y): f32 ' +
      `{ return x(1.) + k; } }\n${f('return new K().g((p) => p * 2.);')}`,
  ],
  [
    'a function whose default has the name of a parameter that is a number as a type',
    `type h = f32;\nfunction g(h: f32, k: f32 = 3. as h): f32 { return h + k; }\n${f('return g(1.);')}`,
  ],
];

describe('a default beside a parameter that takes a function (issue #2606, Rule 8.18)', () => {
  it.each(taken)('takes %s, with the value of TypeScript at each level', (_, body) => {
    const source = program(body);
    const { result } = bothTake(source);
    const want = typescriptValue(source);
    const got = LEVELS.map((level) =>
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['f']!(),
    );
    expect(got).toEqual([want, want, want]);
  });

  const H = 'function h(x: f32): f32 { return x + 1000.; }\n';
  const TAKES = '(h: (p: f32) => f32, k: f32 = h(100.)): f32 { return k; }';
  it.each([
    ['a function', `${H}function g${TAKES}\n${f('return g((p) => p * 2.);')}`],
    [
      'a function of two captures',
      `${H}function g${TAKES}\n${f(`${CD}return g((p) => p * c * d);`)}`,
    ],
    ['a method', `${H}class K { g${TAKES} }\n${f('return new K().g((p) => p * 2.);')}`],
    ['a static method', `${H}class K { static g${TAKES} }\n${f('return K.g((p) => p * 2.);')}`],
    ['a local function', `${H}${f(`function g${TAKES} return g((p) => p * 2.);`)}`],
  ])(
    'refuses a default of %s that calls its parameter, beside a function of that name',
    (_, body) => {
      bothRefuse(
        program(body),
        'TS8020',
        'A default cannot read the parameter "h": the default is filled in where the function is called, and "h" is an expression there, which would then run a second time. Give "k" a default that stands on its own and compute from "h" in the body.',
      );
    },
  );

  it('refuses a call that hands over no function', () => {
    bothRefuse(
      program(G + f('return g();')),
      'TS8019',
      '"g" takes a function for "h", "(p: f32) => f32": hand one over by its name, or write it here as an arrow function.',
    );
  });

  it('refuses a call with one argument too many', () => {
    bothRefuse(
      program(G + f('return g((p) => p, 1., 2.);')),
      'TS8019',
      '"g" takes 0 to 1 argument(s), got 2.',
    );
  });
});
