// Verifies: Rule 6.10
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (body: string): string =>
  '"use typeshade"\n' +
  'let held: vec2 = vec2(1., 2.);\nfunction holds(): vec2 { return held; }\n' +
  'function made(): vec2 { return vec2(1., 2.); }\n' +
  'function same(v: vec2): vec2 { return v; }\n' +
  'function two(): array<vec2, 2> { return [vec2(1., 2.), vec2(3., 4.)]; }\n' +
  `export function f(): f32 {\n${body}\n}\n`;

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  const vec2 = (x: number, y: number): { x: number; y: number } => ({ x, y });
  const mat2x2 = (a: number, b: number, c: number, d: number) => [vec2(a, b), vec2(c, d)];
  const array = (...xs: unknown[]): unknown[] => xs;
  new Function('exports', 'f32', 'vec2', 'mat2x2', 'array', js)(
    exports,
    Math.fround,
    vec2,
    mat2x2,
    array,
  );
  return exports['f']!();
}

const PAIR = 'const [a, b] = [vec2(1., 2.), vec2(3., 4.)];\n';

const taken: readonly (readonly [string, string])[] = [
  ['the program of the issue', `${PAIR}a.x = 5.;\nreturn a.x + b.y;`],
  ['a write to each name', `${PAIR}a.x = 5.;\nb.y += a.x;\na.y++;\nreturn a.x + a.y * 10. + b.y;`],
  [
    'an annotated pattern',
    'const [a, b]: [vec2, vec2] = [vec2(1., 2.), vec2(3., 4.)];\nb.x = 5.;\nreturn a.x + b.x;',
  ],
  [
    'an omitted position',
    'const [, b] = [vec2(1., 2.), vec2(3., 4.)];\nb.x = 5.;\nreturn b.x + b.y;',
  ],
  ['a parenthesized list', 'const [a] = ([(vec2(1., 2.))]);\na.x = 5.;\nreturn a.x + a.y;'],
  [
    'a call of array',
    'const [a, b] = array(vec2(1., 2.), vec2(3., 4.));\na.x = 5.;\nreturn a.x + b.y;',
  ],
  [
    'a pattern inside a pattern',
    'const [[a], [b]] = array(array(vec2(1., 2.)), array(vec2(3., 4.)));\na.x = 5.;\nreturn a.x + b.y;',
  ],
  ['a matrix', 'const [m] = [mat2x2(1., 2., 3., 4.)];\nm[0].x = 5.;\nreturn m[0].x + m[1].y;'],
  [
    'a made value beside a name',
    'let v = vec2(1., 2.);\nconst [a, b] = [v, vec2(3., 4.)];\nb.x = 5.;\nreturn a.x + b.x + v.x;',
  ],
  [
    'a write in a local function',
    `${PAIR}const k = (): void => { a.x = 5.; };\nk();\nreturn a.x + b.y;`,
  ],
  [
    'a declaration in a loop, new at each trip',
    `let s = 0.;\nfor (let i = 0; i < 3; i++) {\n${PAIR}a.x += 5.;\ns += a.x + b.y;\n}\nreturn s;`,
  ],
  [
    'a declaration in the header of a loop',
    'let s = 0.;\nfor (const [a, b] = [vec2(1., 2.), vec2(3., 4.)]; a.x < 5.; ) {\na.x += 1.;\ns += a.x + b.y;\n}\nreturn s;',
  ],
];

const componentWrite = (name: string): string =>
  `"${name}" is a const, and a write to a component of it changes it. Declare it with let to write it.`;

const NAMED = 'let v = vec2(1., 2.);\n';

const refused: readonly (readonly [string, string])[] = [
  ['a name', `${NAMED}const [a] = [v];\na.x = 5.;\nreturn a.x + v.x;`],
  [
    'a call that gives back its parameter',
    `${NAMED}const [a] = [same(v)];\na.x = 5.;\nreturn v.x;`,
  ],
  [
    'a conditional with a name in an arm',
    `${NAMED}const [a] = [v.x > 0. ? v : vec2(0., 0.)];\na.x = 5.;\nreturn v.x;`,
  ],
  [
    'a name inside a nested list',
    `${NAMED}const [[a]] = array(array(v));\na.x = 5.;\nreturn a.x + v.x;`,
  ],
  [
    'fill, which gives one value to every element',
    'const [a, b] = new Array(2).fill(vec2(1., 2.));\na.x = 5.;\nreturn b.x;',
  ],
  ['a call that makes its value', 'const [a] = [made()];\na.x = 5.;\nreturn a.x + a.y;'],
  [
    'a call that gives back a module variable',
    'const [a] = [holds()];\na.x = 5.;\nreturn a.x + held.x;',
  ],
  ['a list a call gives back', 'const [a] = two();\na.x = 5.;\nreturn a.x;'],
];

describe('a component write to a const of an array pattern (issue #2486, Rule 6.10)', () => {
  it.each(taken)('takes %s, with the value of TypeScript at each level', (_, body) => {
    const source = program(body);
    const { result } = bothTake(source);
    const want = typescriptValue(source);
    const got = LEVELS.map((level) =>
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['f']!(),
    );
    expect(got).toEqual([want, want, want]);
  });

  it.each(refused)('keeps the refusal where the element is %s', (_, body) => {
    bothRefuse(program(body), 'TS8005', componentWrite('a'));
  });

  it('keeps the refusal where a function of the namespace gives back its parameter', () => {
    bothRefuse(
      '"use typeshade"\nnamespace N {\n  export function mk(p: vec2): vec2 { return p; }\n' +
        '  export function f(): f32 {\n    let v = vec2(1., 2.);\n    const [a] = [mk(v)];\n' +
        '    a.x = 5.;\n    return a.x + v.x;\n  }\n}\n',
      'TS8005',
      componentWrite('a'),
    );
  });

  it('refuses a whole write after a component write', () => {
    bothRefuse(
      program(`${PAIR}a.x = 5.;\na = vec2(9., 9.);\nreturn a.x + b.y;`),
      'TS8005',
      'Cannot assign to "a" — it is declared with const.',
    );
  });

  it('emits a var for the written name and a let for the other', () => {
    const { result } = bothTake(program(`${PAIR}a.x = 5.;\nreturn a.x + b.y;`));
    expect(result.wgsl).toContain('var a: vec2<f32>');
    expect(result.wgsl).not.toContain('var b');
  });
});
