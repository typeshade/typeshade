// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const DECLARED = `"use typeshade";
type F = (a: f32) => f32;
type K = 'a' | 'b';
class C { v: f32 = 3.; }
function g(a: f32): f32 { return a * 2.; }
function pick(x: f32): K { return x > 1.5 ? 'b' : 'a'; }
`;
const INPUTS = [0, 0.75, 1.2, 2];

function runsAsTypeScript(source: string): void {
  const { result } = bothTake(source);
  expect(INPUTS.map((x) => result.eval('f', [x]))).toEqual(
    INPUTS.map((x) => typescriptValue(source, 'f', [x])),
  );
}

function runsAtEachLevel(source: string): void {
  for (const x of INPUTS) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
}

const program = (union: string, above: string, below: string, body: string): string =>
  `${DECLARED}function mk(x: f32): ${union} { if (x > 1.) { return ${above}; } return ${below}; }
export function f(x: f32): f32 { const r = mk(x); ${body} }
`;

const UNIONS = [
  ['K | f32', 'pick(x)', 'x'],
  ['K | i32', 'pick(x)', '3'],
  ['K | boolean', 'pick(x)', 'x > .5'],
  ['K | C', 'pick(x)', 'new C()'],
  ['K | f32 | null', 'pick(x)', 'null'],
  ['K | f32 | undefined', 'pick(x)', 'undefined'],
  ['F | f32', 'g', 'x'],
  ['F | K', 'g', 'pick(x)'],
  ['F | C', 'g', 'new C()'],
  ['F | f32 | null', 'g', 'null'],
] as const;

describe('typeof reads a key as a string and a function value as a function', () => {
  for (const [union, above, below] of UNIONS)
    for (const word of ['number', 'string', 'function', 'object', 'boolean'])
      it(`${union} against "${word}"`, () => {
        for (const body of [
          `if (typeof r === '${word}') { return 100.; } return 7.;`,
          `return '${word}' !== typeof r ? 100. : 7.;`,
          `switch (typeof r) { case '${word}': { return 100.; } default: { return 7.; } }`,
        ])
          runsAsTypeScript(program(union, above, below, body));
      });
});

describe('a tested key member is read as its own type', () => {
  for (const body of [
    `if (typeof r === 'string') { return r === 'b' ? 1. : 2.; } return r + 10.;`,
    `return typeof r === 'number' ? r + 10. : r === 'b' ? 1. : 2.;`,
    `return typeof r === 'string' && r === pick(x) ? 1. : 2.;`,
    `return typeof r !== 'string' || r === 'b' ? 1. : 2.;`,
  ])
    it(body, () => {
      runsAtEachLevel(program('K | f32', 'pick(x)', 'x', body));
    });
});

describe('an integer-written literal is the number of a union that has a key', () => {
  const show = (union: string, number: string): string =>
    `${DECLARED}function show(r: ${union}): f32 { if (typeof r === 'string') { return r === 'b' ? 200. : 100.; } return ${number}; }\n`;
  for (const body of [
    'return show(1);',
    'const r: K | f32 = 0; return show(r);',
    'let r: K | f32 = 1.5; r = 1; return show(r);',
    'const r: K | f32 = x > 1. ? pick(x) : 1; return show(r);',
    'const o: K | f32 | undefined = x > 1. ? pick(x) : undefined; return show(o ?? 1);',
    'const o: { r: K | f32 } = { r: 1 }; return show(o.r);',
  ])
    it(body, () => {
      runsAtEachLevel(`${show('K | f32', 'r')}export function f(x: f32): f32 { ${body} }\n`);
    });
  it('is the i32 of K | i32', () => {
    runsAtEachLevel(
      `${show('K | i32', 'f32(r)')}export function f(x: f32): f32 { return show(1); }\n`,
    );
  });
});

describe('a key case is no number to an operator', () => {
  const where = 'This is the case where "r" is';
  for (const [body, message] of [
    [
      'return r === 0. ? 1. : 2.;',
      `"===" compares "a" | "b" with f32, and the two have no value in common. Compare a key with a member of its own union. ${where} a "a" | "b".`,
    ],
    [
      'const k = pick(x); return r === k ? 1. : 2.;',
      `"===" compares f32 with "a" | "b", and the two have no value in common. Compare a key with a member of its own union. ${where} an f32.`,
    ],
    [
      'return r + 1.;',
      `A value of "a" | "b" is one of its members, and "+" has nothing to do with one: compare it with === or !==, or switch over it. ${where} a "a" | "b".`,
    ],
  ] as const)
    it(body, () => {
      bothRefuse(program('K | f32', 'pick(x)', 'x', body), 'TS8003', message);
    });
});

describe('a read of an untested member names its typeof test', () => {
  for (const [union, above, body, said] of [
    [
      'K | f32',
      'pick(x)',
      'const k: K = r; return k === "a" ? 1. : 2.;',
      `"r" is ""a" | "b" | f32" here, and "k" is declared a "a" | "b". Test it first, "if (typeof r === "string")".`,
    ],
    [
      'F | f32',
      'g',
      'const h: F = r; return h(x);',
      `"r" is "(p1: f32) => f32 | f32" here, and "h" is declared a (p1: f32) => f32. Test it first, "if (typeof r === "function")".`,
    ],
  ] as const)
    it(union, () => {
      const { compiler, editor } = bothHalves(program(union, above, 'x', body));
      expect(compiler).toEqual([`typeshade TS8003: ${said}`]);
      expect(editor).toContain(`typeshade TS8003: ${said}`);
    });
});
