// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../../testing/both-halves.js';
import {
  fragmentProgram,
  takesAsTypeScript,
  typescriptValue,
} from '../../../../testing/typescript-value.js';

const G =
  'type F = (a: f32) => f32;\n' +
  [1, 2, 3, 4]
    .map((n) => `function g${String(n)}(a: f32): f32 { return a + ${String(n)}.; }\n`)
    .join('');

describe('every pair of declarations that flatten to one name', () => {
  type Kind = readonly [label: string, text: (i: number) => string, read: (i: number) => string];
  const forms: readonly (readonly [string, (name: string, i: number) => string, string])[] = [
    ['number', (n, i) => `const ${n} = ${String(i)}.;`, ''],
    ['constant', (n, i) => `const ${n} = g${String(i)};`, '(0.)'],
    ['function', (n, i) => `function ${n}(a: f32): f32 { return a + ${String(i)}.; }`, '(0.)'],
  ];
  const kinds: readonly Kind[] = [
    ...forms.flatMap(([form, declare, call]): Kind[] => [
      [`file ${form}`, (i) => declare('N_M_q', i), () => `N_M_q${call}`],
      [
        `nested ${form}`,
        (i) => `namespace N { export namespace M { export ${declare('q', i)} } }`,
        () => `N.M.q${call}`,
      ],
      [`flat ${form}`, (i) => `namespace N { export ${declare('M_q', i)} }`, () => `N.M_q${call}`],
      [
        `private ${form}`,
        (i) =>
          `namespace N { ${declare('M_q', i)} ` +
          `export function r${String(i)}(): f32 { return M_q${call}; } }`,
        (i) => `N.r${String(i)}()`,
      ],
    ]),
    [
      'static constant',
      (i) => `class N { x = 1.; static M_q: F = g${String(i)}; }`,
      () => 'N.M_q(0.)',
    ],
    [
      'static method',
      (i) => `class N { x = 1.; static M_q(a: f32): f32 { return a + ${String(i)}.; } }`,
      () => 'N.M_q(0.)',
    ],
    [
      'inherited static constant',
      (i) => `class O { x = 1.; static M_q: F = g${String(i)}; }\nclass N extends O {}`,
      () => 'N.M_q(0.)',
    ],
    [
      'inherited static method',
      (i) =>
        `class O { x = 1.; static M_q(a: f32): f32 { return a + ${String(i)}.; } }\n` +
        'class N extends O {}',
      () => 'N.M_q(0.)',
    ],
    [
      'method',
      (i) => `class N { x = 1.; M_q(a: f32): f32 { return a + ${String(i)}.; } }`,
      () => 'new N().M_q(0.)',
    ],
    [
      'static of a private class',
      (i) =>
        `namespace N { class M { x = 1.; static q: F = g${String(i)}; } ` +
        `export function r${String(i)}(): f32 { return new M().x * ${String(i)}.; } }`,
      (i) => `N.r${String(i)}()`,
    ],
    [
      'entry',
      () => 'namespace N { @compute([1]) export function M_q(): void {} }',
      (i) => `${String(i)}.`,
    ],
  ];
  const isRedeclared = (editor: readonly string[]): boolean =>
    editor.some((line) => line.startsWith('typescript '));
  for (const [k, [first, one, readOne]] of kinds.entries()) {
    it(`${first}: each gets a name of its own, or the program is refused`, () => {
      for (const [second, two, readTwo] of kinds.slice(k)) {
        const [a, b] =
          second.includes('of a private class') || !/class N/.test(two(2))
            ? [one(1), two(2)]
            : [two(2), one(1)];
        const source = fragmentProgram(
          `return ${readOne(1)} * 10. + ${readTwo(2)};`,
          `${G}${a}\n${b}\n`,
        );
        const { compiler, editor } = bothHalves(source);
        if (isRedeclared(editor)) continue;
        const pair = `${first} / ${second}`;
        expect([pair, editor]).toEqual([pair, [...compiler]]);
        if (compiler.length === 0) takesAsTypeScript(source, 'f', [], typescriptValue(source));
        else expect([pair, compiler[0]]).toEqual([pair, expect.stringContaining('TS8023')]);
      }
    }, 90_000);
  }
});
