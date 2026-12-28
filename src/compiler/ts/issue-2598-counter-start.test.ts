// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (body: string): string =>
  `"use typeshade";\nexport function t(ii: i32, vi: u32, f: f32): i32 {\n  ${body}\n}\n`;

const trips = (start: string, before = '', condition = 'q < 1'): string =>
  program(
    `${before}let n = 0;\n  for (let q = ${start}; ${condition}; q++) { n += 1; }\n  return n;`,
  );

const valuesAt = (source: string, args: readonly unknown[] = [1, 1, 1]): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

const at = (value: number): number[] => LEVELS.map(() => value);

const refusal = (subject: string, quotient: string, remedy: string): string =>
  `"${subject}" is an integer by its bit operator, and no operand of "${quotient}" has a ` +
  `declared type, so the "/" does not say which division it is. ${remedy}`;

const float = (edit: string): string => `Write "${edit}" for the float division.`;
const DECLARE = "Declare the type of the division's operands to choose it.";

const TREE = 'let d = (-7|0);\n  ';

describe('a counter with no annotation reads a quotient as a let does (#2598)', () => {
  it.each([
    ['d / 2', TREE, refusal('d', 'd / 2', float('f32(d) / 2'))],
    ['(-7|0) / 2', '', refusal('-7|0', '(-7|0) / 2', float('f32(-7|0) / 2'))],
    ['(d + 1) / 3', TREE, refusal('d + 1', '(d + 1) / 3', float('f32(d + 1) / 3'))],
    ['(7|0) / 2 + 1', '', refusal('7|0', '(7|0) / 2 + 1', float('f32(7|0) / 2 + 1'))],
    ['-((7|0) / 2)', '', refusal('7|0', '-((7|0) / 2)', float('-(f32(7|0) / 2)'))],
    ['ii > 0 ? (-7|0) / 2 : 0', '', refusal('-7|0', '(-7|0) / 2', float('f32(-7|0) / 2'))],
    ['d / 0', TREE, refusal('d', 'd / 0', DECLARE)],
  ])('refuses the start %s', (start, before, sentence) => {
    bothRefuse(trips(start, before), 'TS8003', sentence);
  });

  it('refuses the same quotient in the same words before the loop', () => {
    const body = `${TREE}let n = 0;\n  let q = d / 2;\n  for (; q < 1; q++) { n += 1; }\n  return n;`;
    bothRefuse(program(body), 'TS8003', refusal('d', 'd / 2', float('f32(d) / 2')));
  });

  it('names no integer division where the counter is compared with an i32 (#2603)', () => {
    bothRefuse(trips('(-7|0) / 2', '', 'q < ii'), 'TS8003', refusal('-7|0', '(-7|0) / 2', DECLARE));
    let n = 0;
    for (let q = -7 / 2; q < 1; q++) n += 1;
    expect(valuesAt(trips('i32(-7|0) / 2', '', 'q < ii'))).not.toEqual(at(n));
  });

  it('refuses the quotient of a counter in a header of two names', () => {
    bothRefuse(
      program('let n = 0;\n  for (let q = (-7|0) / 2, k = 0; q < 1; q++) { n += 1; }\n  return n;'),
      'TS8003',
      refusal('-7|0', '(-7|0) / 2', float('f32(-7|0) / 2')),
    );
  });

  it('runs the edit that the refusal names as TypeScript runs the quotient', () => {
    let n = 0;
    for (let q = -7 / 2; q < 1; q++) n += 1;
    expect(valuesAt(trips('f32(d) / 2', TREE))).toEqual(at(n));
    expect(valuesAt(trips('f32(-7|0) / 2'))).toEqual(at(n));
    expect(valuesAt(trips('-7 / 2'))).toEqual(at(n));
  });

  it('keeps a start whose quotient is an integer', () => {
    const halves = bothTake(trips('(8|0) / 2', '', 'q < 9'));
    expect(halves.hover('q = (8|0)')).toContain('let q: i32');
    expect(valuesAt(trips('(8|0) / 2', '', 'q < 9'))).toEqual(at(5));
  });

  it('truncates the quotient where the header states the integer type', () => {
    const annotated = program(
      'let n = 0;\n  for (let q: i32 = (-7|0) / 2; q < 1; q++) { n += 1; }\n  return n;',
    );
    expect(valuesAt(annotated)).toEqual(at(4));
    expect(valuesAt(trips('i32((-7|0) / 2)'))).toEqual(at(4));
    expect(valuesAt(trips('ii / 2'), [-7, 1, 1])).toEqual(at(4));
  });
});
