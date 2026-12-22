import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const program = (body: string): string =>
  `"use typeshade";\nexport function t(ii: i32, vi: u32): i32 {\n  ${body}\n}\n`;

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const D = 'let c = (3000000000 | 0);\n  let d = c;\n  ';
const TS_D = 3000000000 | 0;
const NO_EDIT = "Declare the type of the division's operands to choose it.";
const integer = (edit: string): string => `Write "${edit}" for the integer division.`;
const float = (edit: string): string => `Write "${edit}" for the float comparison.`;

const refused = (subject: string, quotient: string, remedy: string): string =>
  `"${subject}" is an integer by its bit operator, and no operand of "${quotient}" has a ` +
  `declared type, so the "/" does not say which division it is. ${remedy}`;

const PAST_F32 = [16777215, 16777216, 16777217, 33554435, 2147483647];
const SIGNED = [...[-3, -2, -1, 0, 1, 2, 3], ...PAST_F32, ...PAST_F32.map((n) => -n), -2147483648];
const UNSIGNED = [0, 1, 2, 3, ...PAST_F32, 4294967295];

function answers(body: string, peer: 'ii' | 'vi', expected: (n: number) => boolean): void {
  const { result } = bothTake(program(body));
  for (const level of LEVELS) {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    const run = cpu.fns['t'] as (ii: number, vi: number) => unknown;
    for (const n of peer === 'ii' ? SIGNED : UNSIGNED) {
      const value = peer === 'ii' ? run(n, 0) : run(0, n);
      expect({ level, n, value }).toEqual({ level, n, value: expected(n) ? 1 : 0 });
    }
  }
}

const returned = (comparison: string, before = ''): string =>
  `${before}return ${comparison} ? 1 : 0;`;

describe('a comparison of a quotient beside a typed integer names an edit that keeps its value (#2603)', () => {
  it.each([
    ['(5 | 0) / 2 > ii', 'f32(5 | 0) / 2 > f32(ii)', (n: number) => 5 / 2 > n],
    ['(5 | 0) / 2 <= ii', 'f32(5 | 0) / 2 <= f32(ii)', (n: number) => 5 / 2 <= n],
    ['(5 | 0) / 2 === ii', 'f32(5 | 0) / 2 === f32(ii)', (n: number) => 5 / 2 === n],
    ['(5 | 0) / 2 !== ii', 'f32(5 | 0) / 2 !== f32(ii)', (n: number) => 5 / 2 !== n],
    ['(-5 | 0) / 2 < ii', 'f32(-5 | 0) / 2 < f32(ii)', (n: number) => -5 / 2 < n],
    ['ii < (5 | 0) / 2', 'f32(ii) < f32(5 | 0) / 2', (n: number) => n < 5 / 2],
    ['(5 | 0) / 2 > vi', 'f32(5 | 0) / 2 > f32(vi)', (n: number) => 5 / 2 > n],
    ['(-5 | 0) / 2 < vi', 'f32(-5 | 0) / 2 < f32(vi)', (n: number) => -5 / 2 < n],
  ] as const)('names the comparison in f32 for %s', (comparison, edit, expected) => {
    const subject = comparison.includes('-5') ? '-5 | 0' : '5 | 0';
    bothRefuse(
      program(returned(comparison)),
      'TS8003',
      refused(subject, `(${subject}) / 2`, float(edit)),
    );
    answers(returned(edit), comparison.includes('vi') ? 'vi' : 'ii', expected);
  });

  it.each([
    ['(5 | 0) / 2 < ii', 'i32(5 | 0) / 2', (n: number) => 5 / 2 < n],
    ['(5 | 0) / 2 >= ii', 'i32(5 | 0) / 2', (n: number) => 5 / 2 >= n],
    ['(-5 | 0) / 2 > ii', 'i32(-5 | 0) / 2', (n: number) => -5 / 2 > n],
    ['ii > (5 | 0) / 2', 'i32(5 | 0) / 2', (n: number) => n > 5 / 2],
    ['(5 | 0) / 2 >= vi', 'u32(5 | 0) / 2', (n: number) => 5 / 2 >= n],
  ] as const)('keeps the integer division for %s', (comparison, edit, expected) => {
    const subject = comparison.includes('-5') ? '-5 | 0' : '5 | 0';
    const quotient = `(${subject}) / 2`;
    bothRefuse(program(returned(comparison)), 'TS8003', refused(subject, quotient, integer(edit)));
    const peer = comparison.includes('vi') ? 'vi' : 'ii';
    answers(returned(comparison.replace(quotient, edit)), peer, expected);
  });

  it('names the comparison in f32 for a quotient that divides by a binding', () => {
    const edit = '7 / f32(i32(d)) < f32(ii)';
    bothRefuse(program(returned('7 / d < ii', D)), 'TS8003', refused('d', '7 / d', float(edit)));
    answers(returned(edit, D), 'ii', (n) => 7 / TS_D < n);
  });

  it('names the comparison in f32 for a sum over the quotient', () => {
    const edit = 'f32(5 | 0) / 2 + 1 > f32(ii)';
    const message = refused('5 | 0', '(5 | 0) / 2 + 1', float(edit));
    bothRefuse(program(returned('(5 | 0) / 2 + 1 > ii')), 'TS8003', message);
    answers(returned(edit), 'ii', (n) => 5 / 2 + 1 > n);
  });

  it.each([
    ['a binding of the quotient', `${D}let q = 7 / d;\n  return q < ii ? 1 : 0;`, 'd', '7 / d'],
    [
      'a quotient that f32 rounds to an integer',
      returned('(16777217 | 0) / 2 > ii'),
      '16777217 | 0',
      '(16777217 | 0) / 2',
    ],
    ['a quotient by 0', returned('(5 | 0) / 0 > ii'), '5 | 0', '(5 | 0) / 0'],
  ])('names no edit for %s', (_, body, subject, quotient) => {
    bothRefuse(program(body), 'TS8003', refused(subject, quotient, NO_EDIT));
  });
});
