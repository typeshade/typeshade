// Verifies: Rule 5.1
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const INPUTS: readonly (readonly [number, number])[] = [
  [1, 1],
  [0, -1],
  [1, 5],
  [0, 0],
  [3, 31],
  [-1, -2147483648],
  [1, 2147483647],
];

const program = (body: string): string =>
  `"use typeshade";\nexport function t(p: f32, j: i32): f32 {\n  ${body}\n}\n`;

function typeScriptValue(source: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source.replace('export ', ''), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers = 'const f32 = Math.fround, i32 = (x) => x | 0;\n';
  return new Function(`${helpers}${js}\nreturn t(${args.join(', ')});`)() as number;
}

const PAST = 'let a = 1 << 30;\n  a = a + a;\n  ';

const taken: readonly (readonly [string, string])[] = [
  ['the program of the issue', `${PAST}let b = a | j;\n  return f32(b % 3);`],
  ['| with the tree on the right', `${PAST}let b = j | a;\n  return f32(b % 3);`],
  ['&', `${PAST}let b = a & j;\n  return f32(b % 3);`],
  ['^ under f32()', `${PAST}return f32(a ^ j);`],
  ['<< by a typed amount', `${PAST}let b = a << j;\n  return f32(b % 3);`],
  ['a typed mask', `${PAST}return f32(a & i32(7));`],
  ['a conversion as the operand', `${PAST}return f32((a | i32(p)) % 3);`],
  ['a comparison', `${PAST}let b = a | j;\n  return b < 0 ? 1. : 2.;`],
  [
    'a tree that a loop grows',
    'let a = 1 << 30;\n  for (let i = 0; i < 3; i++) { a = a + a; }\n  return f32((a | j) % 3);',
  ],
  [
    'a tree that one path grows',
    'let a = 1 << 30;\n  if (p > 0.) { a = a + a; }\n  return f32((a | j) % 3);',
  ],
  ['a tree inside i32', 'let a = 1 << 30;\n  return f32((a | j) % 3);'],
  ['a mask over a shift by a typed amount', `${PAST}let b = a << j;\n  return f32(b & 7);`],
  ['an untyped operand', `${PAST}let k = 1;\n  return f32((a | k) % 3);`],
];

const unproven = (subject: string, operator: string, remedy = ''): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${subject}" agree, ` +
  `so the "${operator}" does not say which value it means.${remedy}`;

const convert = (subject: string): string => ` Write "i32(${subject})" for the i32 value.`;

const ROUNDED = 'for (let i = 0; i < 23; i++) { b = b + b + 1; }\n  ';

const refused: readonly (readonly [string, string, string])[] = [
  ['a + j', `${PAST}let b = a + j;\n  return f32(b % 3);`, unproven('b', '%', convert('b'))],
  ['a * j', `${PAST}return f32(a * j);`, unproven('a * j', 'f32()', convert('a * j'))],
  ['a >> j', `${PAST}return f32(a >> j);`, unproven('a', '>>', convert('a'))],
  [
    'a sum over the result',
    `${PAST}let b = a | j;\n  b = b + b;\n  return f32(b % 3);`,
    unproven('b', '%', convert('b')),
  ],
  [
    'a sum over a shifted tree that TypeScript rounds, then |',
    `let a = 1 << 30;\n  let b = a << j;\n  ${ROUNDED}return f32(b | j);`,
    unproven('b | j', 'f32()', convert('b | j')),
  ],
  [
    'a sum over a shifted tree that TypeScript rounds, then a typed mask',
    `let a = 1 << 30;\n  let b = a << j;\n  ${ROUNDED}return f32(b & i32(7));`,
    unproven('b & i32(7)', 'f32()', convert('b & i32(7)')),
  ],
  ...['b | j', '-j << b', 'b & 7'].flatMap((use) =>
    ['a | j', '-(a | j)', '~(a | j)', '(a | j) << j', 'p > 0. ? a | j : 3'].map(
      (start): readonly [string, string, string] => [
        `a sum over ${start} that TypeScript rounds, then ${use}`,
        `${PAST}let b = ${start};\n  ${ROUNDED}return f32(${use});`,
        unproven(use, 'f32()', start === '(a | j) << j' ? '' : convert(use)),
      ],
    ),
  ),
  [
    'a product that TypeScript rounds, then |',
    'let a = 123456789 | 0;\n  let c = a * a;\n  return f32((c | j) % 3);',
    unproven('c | j', '%'),
  ],
  [
    'a product that TypeScript rounds, then <<',
    'let a = 123456789 | 0;\n  let c = a * a;\n  return f32((c << j) % 3);',
    unproven('c << j', '%'),
  ],
];

describe('a bit operator over an i32 tree past i32 and a typed i32 (issue #2497, Rule 5.1)', () => {
  it.each(taken)('takes %s, with the value of TypeScript at each level', (_, body) => {
    const source = program(body);
    const { result } = bothTake(source);
    for (const level of LEVELS) {
      const t = compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t']!;
      for (const args of INPUTS) {
        expect([level, args, Number(t(...args)) + 0]).toEqual([
          level,
          args,
          typeScriptValue(source, args) + 0,
        ]);
      }
    }
  });

  it.each(refused)('keeps the refusal of %s in both halves', (_, body, text) => {
    bothRefuse(program(body), 'TS8003', text);
  });
  it('divides the result as the i32 of its typed operand, as inside the range of i32', () => {
    const quotient = (tree: string): unknown =>
      bothTake(program(`${tree}return f32((a | j) / 2);`)).result.eval('t', [0, -1]);
    expect(quotient(PAST)).toBe(quotient('let a = 1 << 30;\n  '));
  });
});
