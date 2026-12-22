import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { withSharedApi } from './program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const ARGS = [-3, 7, 2.5] as const;

const program = (body: string, ret = 'f32'): string =>
  `"use typeshade";\nexport function t(ii: i32, vi: u32, f: f32): ${ret} {\n  ${body}\n}\n`;

const typeScriptValue = (source: string): number => {
  const js = withSharedApi((api) =>
    api.transpileModule(source.replace('export ', ''), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, select = (a, b, c) => (c ? b : a);\n';
  return new Function(`${helpers}${js}\nreturn t(${ARGS.join(', ')});`)() as number;
};

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly number[]) => number)(...ARGS);
  });
};

const agreesWithTypeScript = (source: string): void => {
  const want = typeScriptValue(source);
  expect(valuesAt(source)).toEqual([want, want, want]);
};

const blind = (subject: string, at: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${subject}" agree, ` +
  `so the "${at}" does not say which value it means.`;

const stated = (subject: string, bits: number, value: number, at: string): string =>
  `"${subject}" is ${String(bits)} on its u32 bits and ${String(value)} in TypeScript, ` +
  `so the "${at}" does not say which value it means.`;

const PAST = 'let c = (3000000001|0);\n  let d = c * 3000000001;\n  ';
const BELOW = 'let c = (3000000001|0);\n  let d = c * 3;\n  ';
const FORTY = 'let acc = (3|0);\n  for (let k = 0; k < 40; k++) {\n    acc = acc * 3;\n  }\n  ';
const THREE =
  'let c = (3000000001|0);\n  for (let k = 0; k < 3; k++) {\n    c = c * 1000003;\n  }\n  ';

describe('issue 1377: a product whose TypeScript value passes 2^53 is unproven (D2, Rule 5.1)', () => {
  it.each([
    ['a typed mask', `${PAST}return f32(d & u32(255));`, 'd & u32(255)'],
    ['a typed constant mask', `${PAST}const M: u32 = 255;\n  return f32(d & M);`, 'd & M'],
    ['a mask after forty products', `${FORTY}return f32(acc & 255);`, 'acc & 255'],
    ['a mask after three products', `${THREE}return f32(c & 255);`, 'c & 255'],
  ] as const)('%s is refused in both halves, with no edit', (_, body, subject) => {
    const source = program(body);
    expect(typeScriptValue(source)).toBe(0);
    bothRefuse(source, 'TS8003', blind(subject, 'f32()'));
  });

  it('a written mask states its two readings, with no edit', () => {
    const source = program(`${PAST}return f32(d & 255);`);
    expect(typeScriptValue(source)).toBe(0);
    bothRefuse(source, 'TS8003', stated('d & 255', 1, 0, 'f32()'));
  });

  it.each([
    [
      'i32() of a written mask',
      `${PAST}return f32(i32(d & 255));`,
      stated('d & 255', 1, 0, 'i32()'),
    ],
    [
      'u32() of a written mask',
      `${PAST}return f32(u32(d & 255));`,
      stated('d & 255', 1, 0, 'u32()'),
    ],
    [
      'i32() of a typed mask',
      `${PAST}return f32(i32(d & u32(255)));`,
      blind('d & u32(255)', 'i32()'),
    ],
    [
      'i32() after forty products',
      `${FORTY}return f32(i32(acc & 255));`,
      blind('acc & 255', 'i32()'),
    ],
    ['i32() after three products', `${THREE}return f32(i32(c & 255));`, blind('c & 255', 'i32()')],
  ] as const)(
    'the edit the refusal named before, %s, gives another value than TypeScript, so it is refused',
    (_, body, sentence) => {
      const source = program(body);
      expect(typeScriptValue(source)).toBe(0);
      bothRefuse(source, 'TS8003', sentence);
    },
  );

  it('a product beside a typed u32 that can pass 2^53 is unproven', () => {
    const source = program('let a = (0xF0000001|0);\n  let d = a * vi;\n  return f32(d & 0xFF);');
    bothRefuse(source, 'TS8003', blind('d & 0xFF', 'f32()'));
  });

  it.each([
    ['a typed mask of a product below 2^53', `${BELOW}return f32(d & u32(255));`],
    ['i32() of a written mask of a product below 2^53', `${BELOW}return f32(i32(d & 255));`],
    [
      'a product by a power of two beside a typed u32',
      'let a = (0xF0000000|0);\n  let d = a * vi;\n  return f32(d & 0xFF);',
    ],
    [
      'a mask of a sum beside a typed u32',
      'let a = (0xF0000000|0);\n  return f32((a + vi) & 0xFF);',
    ],
    [
      'a counted loop of five products',
      'let acc = (1|0);\n  for (let k = 0; k < 5; k++) {\n    acc = acc * 3;\n  }\n  return f32(i32(acc));',
    ],
  ] as const)("a neighbour that stays below 2^53 compiles to TypeScript's value: %s", (_, body) => {
    agreesWithTypeScript(program(body));
  });

  it('a hash loop whose bit operator keeps each value in i32 still compiles its i32()', () => {
    agreesWithTypeScript(
      program(
        'let h = (7|0);\n  for (let k = 0; k < 40; k++) {\n    h = (h * 31 + k) | 0;\n  }\n  return i32(h);',
        'i32',
      ),
    );
  });

  it("the edit a refusal of a product below 2^53 names gives TypeScript's value", () => {
    const source = program(`${BELOW}return f32(d);`);
    bothRefuse(
      source,
      'TS8003',
      `${stated('d', 410065411, -3884901885, 'f32()')} Write "i32(d)" for the i32 value.`,
    );
    agreesWithTypeScript(source.replace('f32(d)', 'f32(i32(d))'));
  });

  it("the hash loop names its edit, and the edit gives TypeScript's value", () => {
    const source = program(
      'let h = (7|0);\n  for (let k = 0; k < 40; k++) {\n    h = (h * 31 + k) | 0;\n  }\n  return f32(h);',
    );
    bothRefuse(source, 'TS8003', `${blind('h', 'f32()')} Write "i32(h)" for the i32 value.`);
    agreesWithTypeScript(source.replace('f32(h)', 'f32(i32(h))'));
  });
  const WHILE = (pre: string, store: string): string =>
    `let d = (${pre}|0);\n  let m = (0|0);\n  let k = 0;\n  while (k < 40) {\n    k++;\n    ${store}\n  }\n  `;

  it.each([
    ['a product stored through another variable', WHILE('3', 'm = d * 3;\n    d = m + 1;')],
    ['a product in a conditional arm', WHILE('3', 'd = ii > 0 ? d : d * 3;')],
    ['a sum that triples', WHILE('1', 'd = d + d + d + 1;')],
    [
      'a sum that doubles in a counted loop',
      'let d = (3|0);\n  for (let k = 0; k < 60; k++) {\n    d = d + d + 1;\n  }\n  ',
    ],
  ] as const)(
    'review of #2496: a loop whose values keep growing names no edit, and its i32() is refused: %s',
    (_, body) => {
      const source = program(`${body}return f32(d & 255);`);
      bothRefuse(source, 'TS8003', blind('d & 255', 'f32()'));
      const converted = source.replace('f32(d & 255)', 'f32(i32(d & 255))');
      bothRefuse(converted, 'TS8003', blind('d & 255', 'i32()'));
    },
  );

  it('review of #2496: a counted loop of thirty products stays below 2^53 and compiles', () => {
    agreesWithTypeScript(
      program(
        'let acc = (1|0);\n  for (let k = 0; k < 30; k++) {\n    acc = acc * 3;\n  }\n  return i32(acc);',
        'i32',
      ),
    );
  });

  it('review of #2496: a counted loop of forty products passes 2^53 and refuses its i32()', () => {
    const source = program(
      'let acc = (1|0);\n  for (let k = 0; k < 40; k++) {\n    acc = acc * 3;\n  }\n  return i32(acc);',
      'i32',
    );
    bothRefuse(source, 'TS8003', blind('acc', 'i32()'));
  });

  it('review of #2496: a while counter that grows by one keeps its edit', () => {
    const source = program(
      'let k = (0|0);\n  while (i32(k) < 5) {\n    k = k + 1;\n  }\n  return f32(k);',
    );
    agreesWithTypeScript(source.replace('return f32(k);', 'return f32(i32(k));'));
  });
});
