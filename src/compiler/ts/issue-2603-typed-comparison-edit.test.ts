import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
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

  it.each([
    ['(5 | 0) / 2 * 5 === ii', 'f32(5 | 0) / 2 * 5 === f32(ii)', (n: number) => 12.5 === n],
    ['(5 | 0) / 2 * 5 !== ii', 'f32(5 | 0) / 2 * 5 !== f32(ii)', (n: number) => 12.5 !== n],
    [
      '(5 | 0) / 2 * 5 - 10 === ii',
      'f32(5 | 0) / 2 * 5 - 10 === f32(ii)',
      (n: number) => 2.5 === n,
    ],
    ['(5 | 0) / 2 > ii + 1', 'f32(5 | 0) / 2 > f32(ii + 1)', (n: number) => 2.5 > ((n + 1) | 0)],
  ] as const)(
    'sees the truncated value far from the exact one: %s',
    (comparison, edit, expected) => {
      const quotient = comparison.split(/ (?:===|!==|>) /)[0]!;
      bothRefuse(program(returned(comparison)), 'TS8003', refused('5 | 0', quotient, float(edit)));
      answers(returned(edit), 'ii', expected);
      for (const n of [10, 11, 12, 13]) {
        const { result } = bothTake(program(returned(edit)));
        const cpu = compileModule(result.module, { precision: 'f32' });
        expect((cpu.fns['t'] as (n: number, v: number) => unknown)(n, 0)).toBe(expected(n) ? 1 : 0);
      }
    },
  );

  it('keeps the integer edit where a bound makes both quotients equal', () => {
    const body = returned('min((5 | 0) / 2, 2) + ii > 3');
    const edit = 'i32(5 | 0) / 2';
    bothRefuse(program(body), 'TS8003', refused('5 | 0', '(5 | 0) / 2', integer(edit)));
    answers(body.replace('(5 | 0) / 2', edit), 'ii', (n) => ((2 + n) | 0) > 3);
  });

  it('names the integer division of a negated quotient', () => {
    const body = returned('-((5 | 0) / 2) > ii');
    const edit = '-(i32(5 | 0) / 2)';
    bothRefuse(program(body), 'TS8003', refused('5 | 0', '-((5 | 0) / 2)', integer(edit)));
    answers(returned(`${edit} > ii`), 'ii', (n) => -5 / 2 > n);
  });

  it('names the comparison in f32 over a constant that another line reads as an integer', () => {
    const before = 'let k = 5;\n  let z: i32 = k;\n  ';
    const edit = 'f32(k) / 2 > f32(ii)';
    const message =
      '"k" is an i32 where another line reads it, and no operand of "k / 2" has a declared type, ' +
      `so the "/" does not say which division it is. ${float(edit)}`;
    bothRefuse(program(returned('k / 2 > ii', before)), 'TS8003', message);
    answers(returned(edit, before), 'ii', (n) => 5 / 2 > n);
  });

  it.each([
    ['a line comment inside the division', '(5 | 0) // c\n / 2 > ii', '5 | 0', '(5 | 0) // c / 2'],
    [
      'a quotient that an f32 cannot hold',
      '(1 | 0) / 10000000000000000000000000 / 10000000000000000000000000 !== ii',
      '1 | 0',
      '(1 | 0) / 10000000000000000000000000 / 10000000000000000000000000',
    ],
  ])('names no edit for %s', (_, comparison, subject, quotient) => {
    bothRefuse(program(returned(comparison)), 'TS8003', refused(subject, quotient, NO_EDIT));
  });

  it('reads a long chain of names that hold a refused quotient once for each name', () => {
    const chain = Array.from({ length: 40 }, (_, i) => `const b${i + 1} = b${i} * b${i} + b${i};`);
    const started = performance.now();
    const { compiler } = bothHalves(
      program(`const b0 = (7 | 0) / 2;\n  ${chain.join('\n  ')}\n  return b40 > ii ? 1 : 0;`),
    );
    expect(compiler[0]).toContain('does not say which division it is');
    expect(performance.now() - started).toBeLessThan(30_000);
  });

  it('names no edit in a module where another refusal has none', () => {
    const { compiler, editor } = bothHalves(
      program(returned('(5 | 0) / 2 > ii && (16777217 | 0) / 2 > ii')),
    );
    expect(compiler).toHaveLength(2);
    expect(compiler.join()).not.toContain('Write "');
    expect(editor).toEqual(compiler);
  });

  it('names no declaration of a static field whose truncated quotient a comparison reads', () => {
    const before = 'class C { static K = 5; }\nexport function';
    const source = program('let z: i32 = C.K;\n  return C.K / 2 > ii ? 1 : 0;');
    bothRefuse(
      source.replace('export function', before),
      'TS8003',
      '"C.K" is an i32 where another line reads it, and no operand of "C.K / 2" has a declared ' +
        `type, so the "/" does not say which division it is. ${NO_EDIT}`,
    );
  });

  it('names no declaration for a /= whose variable a comparison reads', () => {
    const said =
      '"k" is an i32 where another line reads it, and no operand of "k /= 2" has a declared ' +
      'type, so the "/=" does not say which division it is.';
    const body = (result: string): string =>
      `let k = 5;\n  let z: i32 = k;\n  k /= 2;\n  return ${result};`;
    for (const result of [
      'k > ii ? 1 : 0',
      '-k < -ii ? 1 : 0',
      'k * 2 > 4 ? 1 : 0',
      'Math.max(k, 0) > ii ? 1 : 0',
      '(ii > 0 ? k : 0) > ii ? 1 : 0',
    ]) {
      bothRefuse(program(body(result)), 'TS8003', said);
    }
    const held = body('m > 3 ? 1 : 0').replace('return', 'const m = k + 1;\n  return');
    bothRefuse(program(held), 'TS8003', said);
    const edit = 'Write "let k: i32 = 5" for the integer division.';
    bothRefuse(program(body('i32(k)')), 'TS8003', `${said} ${edit}`);
  });

  it.each([
    ['vec2u', 'return vec2u(c / 3, 1);'],
    ['vec3u', 'return vec3u(1, c / 3, 1);'],
    ['vec4u', 'return vec4u(1, 1, 1, c / 3);'],
    ['u32', 'let a = array<u32, 2>(c / 3, 1);\n  return a[0];'],
  ])('names no declared u32 edit for a quotient of a constant in a %s position', (result, body) => {
    const source = program(`const c = (3000000000 | 0);\n  ${body}`);
    bothRefuse(
      source.replace('): i32 {', `): ${result} {`),
      'TS8003',
      `"c" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "/" does not ` +
        'say which value it means.',
    );
  });

  it('names the u32 bits of a binding in a u32 position, and none of a constant beside it', () => {
    const value = (name: string): string =>
      `"${name}" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "/" does ` +
      'not say which value it means.';
    const vector = (body: string): string => program(body).replace('): i32 {', '): vec2u {');
    const constant = 'const c = (3000000000 | 0);\n  ';
    bothRefuse(vector(`${D}return vec2u(d / 3, 1);`), 'TS8003', [
      `${value('d')} Write "u32(d)" for the u32 value.`,
    ]);
    bothRefuse(vector(`${constant}return vec2u(c / 3, 1);`), 'TS8003', [value('c')]);
    const { result } = bothTake(program(`${D}return i32(vec2u(u32(d) / 3, 1).x);`));
    for (const level of LEVELS) {
      const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
      expect((cpu.fns['t'] as (ii: number, vi: number) => unknown)(0, 0)).toBe(1000000000);
    }
    expect(TS_D / 3).toBeLessThan(0);
  });
});
