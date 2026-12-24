// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { withSharedApi } from './program/session.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (loop: string): string => `"use typeshade";
const EIGHT = 8;
const BIG = 16777216;
const TENTH = 0.1;
const ZERO: f32 = 0.;
const CAST: f32 = f32(BIG) + 1 + 1;
const LARGER = Math.max(BIG + 1, 0) + 1;
const FOLDED = BIG + 2 + 2;
const CAST_EXACT = f32(BIG) + 4;
const LARGEST = Math.max(16777220, 3);
const QUOTIENT = f32(BIG) / 1 + 4;
const ROUNDED = f32(16777217);
const NOTHING = f32(BIG + 1) - 16777216;
declare const xs: storage<array<f32>>;
function hi(a: i32): i32 { return a; }
export function t(vi: u32, ii: i32, x: f32): f32 {
  let a = 0.;
  ${loop}
  return a;
}`;

const typeScriptValue = (source: string): number => {
  const { outputText: js } = withSharedApi((api) =>
    api.transpileModule(source.replace('export ', ''), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  );
  const helpers =
    'const f32 = Math.fround, f64 = Number, i32 = (x) => x | 0, u32 = (x) => x >>> 0;\n';
  return new Function(`${helpers}${js}\nreturn t(3, 5, 2);`)() as number;
};

const valuesOf = (source: string): number[] =>
  LEVELS.map((level) => {
    const module = optimizeAt(bothTake(source).result.module, level);
    const cpu = compileModule(module, { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly number[]) => number)(3, 5, 2);
  });

const takesTypeScriptValue = (loop: string, value: number): void => {
  const source = program(loop);
  expect(typeScriptValue(source)).toBe(value);
  expect(valuesOf(source)).toEqual([value, value, value]);
};

const refuses = (loop: string, sentence: string): void => {
  bothRefuse(program(loop), 'TS8007', sentence);
};

describe('a for counter started by an f32 conversion is an f32 (Rule 7.5)', () => {
  it.each([
    'f32(3)',
    '(f32(3))',
    '+f32(3)',
    'f32(i32(3))',
    'f32(u32(3))',
    'f32(3) as f32',
    'f32(3) as number',
    'f32(3) satisfies f32',
    'f32(3)!',
    'f32(3) as unknown as f32',
    '3 as f32',
    '<f32>3',
    '3 satisfies f32',
    '3.0',
    '3.0 as number',
  ])('let j = %s counts in f32 and gives the value of TypeScript', (start) => {
    const loop = `for (let j = ${start}; j < 8; j++) { a += f32(j / 2); }`;
    takesTypeScriptValue(loop, 12.5);
    const halves = bothTake(program(loop));
    expect(halves.hover('j =')).toContain('let j: f32');
    expect(halves.result.wgsl).toContain('for (var j: f32 = 3.0; (j < 8.0);');
  });

  it.each([
    ['a step of 2', 'for (let j = f32(3); j < 8; j += 2) { a += j / 2; }', 7.5],
    ['a step of 0.5', 'for (let j = f32(3); j < 5; j += 0.5) { a += j; }', 15],
    ['a decrease', 'for (let j = f32(8); j > 3; j--) { a += j / 2; }', 15],
    ['a decrease by a sum', 'for (let j = f32(8); j >= 3; j = j - 2) { a += j / 2; }', 9],
    ['a factor', 'for (let j = f32(3); j < 20; j *= 2) { a += j / 2; }', 10.5],
    ['a named bound', 'for (let j = f32(3); j < EIGHT; j++) { a += j / 2; }', 12.5],
    ['a second name', 'for (let j = f32(3), k = 0; j < 8; j++, k++) { a += j / 2; }', 12.5],
    ['a runtime bound', 'for (let j = f32(0); j < x; j++) { a += j / 2; }', 0.5],
    ['a step of 2 past 2^24', 'for (let j = f32(BIG); j < 16777224; j += 2) { a += 1.; }', 4],
    ['a decrease from 2^24', 'for (let j = f32(BIG); j > 16777210; j--) { a += 1.; }', 6],
  ])('runs %s as TypeScript runs it', (_, loop, value) => {
    takesTypeScriptValue(loop, value);
  });

  it.each([
    ['3', 'i32', 25],
    ['i32(3)', 'i32', 25],
    ['+i32(3)', 'i32', 25],
    ['u32(3)', 'u32', 25],
    ['+u32(3)', 'u32', 25],
    ['u32(3) as u32', 'u32', 25],
    ['u32(3) satisfies u32', 'u32', 25],
    ['3 as number', 'i32', 25],
  ])('keeps the type of the neighbour let j = %s, an %s', (start, type, value) => {
    const loop = `for (let j = ${start}; j < 8; j++) { a += f32(j); }`;
    takesTypeScriptValue(loop, value);
    expect(bothTake(program(loop)).hover('j =')).toContain(`let j: ${type}`);
  });

  it('keeps an annotated i32 counter an i32', () => {
    takesTypeScriptValue('for (let j: i32 = 3; j < 8; j++) { a += f32(j); }', 25);
  });
});

describe('what an f32 counter costs an author, each with a sentence (OD-13)', () => {
  const MISMATCH =
    'no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';
  it.each([
    ['j < 8', 'a += xs[j];', 'Index must be i32 or u32.'],
    ['j < 8', 'a += f32(hi(j));', 'Argument 1 of "hi" type mismatch.'],
    ['j < ii', 'a += 1.;', `Type mismatch: cannot compare f32 and i32 — ${MISMATCH}`],
    ['j < vi', 'a += 1.;', `Type mismatch: cannot compare f32 and u32 — ${MISMATCH}`],
  ])('for (let j = f32(0); %s; j++) { %s } is refused', (condition, body, sentence) => {
    bothRefuse(program(`for (let j = f32(0); ${condition}; j++) { ${body} }`), 'TS8003', sentence);
  });

  it('takes the written conversion of each such use', () => {
    bothTake(program('for (let j = f32(0); j < 8; j++) { a += xs[i32(j)]; }'));
    takesTypeScriptValue('for (let j = f32(0); j < f32(ii); j++) { a += f32(hi(i32(j))); }', 10);
  });

  it('runs a kernel loop on the CPU with TS8070 in both halves', () => {
    const halves = bothHalves(`"use typeshade";
export function twice(src: array<f32>, out: array<f32>) {
  for (let i = f32(0); i < 64; i++) { out[u32(i)] = src[u32(i)] * 2.0; }
}`);
    expect(halves.compiler).toEqual([]);
    const warnings = halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);
    expect(warnings).toEqual([expect.stringContaining('TS8070')]);
    expect(halves.editor).toEqual(warnings);
  });
});

describe('an f32 step that rounds away never ends the loop (TS8007, Rule 7.5)', () => {
  const AT_START =
    'for (j = 16777216; j < 16777220; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.';

  it.each([
    ['let j = f32(16777216); j < 16777220; j++', AT_START],
    ['let j = f32(BIG); j < 16777220; j++', AT_START],
    ['let j = f32(BIG); j < FOLDED; j++', AT_START],
    ['let j = f32(BIG); j < CAST_EXACT; j++', AT_START],
    ['let j = f32(BIG); j < LARGEST; j++', AT_START],
    ['let j = 16777216.0; j < 16777220; j++', AT_START],
    ['let j: f32 = 16777216.; j < 16777220.; j += 1.', AT_START],
    ['let j: f32 = BIG; 16777220. > j; j = 1. + j', AT_START],
    [
      'let j = f32(0); j < 100000000; j++',
      'for (j = 0; j < 100000000; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
    [
      'let j = f32(3); j <= 16777217; j++',
      'for (j = 3; j <= 16777217; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
    [
      'let j = f32(16777220); j > 16777210; j--',
      'for (j = 16777220; j > 16777210; j -= 1) does not exit: "j -= 1" leaves "j" at 16777220 in f32.',
    ],
    [
      'let j = f32(0); j !== 1; j += TENTH',
      'for (j = 0; j != 1; j += 0.1) does not exit: "j += 0.1" leaves "j" at 2097152 in f32.',
    ],
    [
      'let j = f32(3); j < 8; j--',
      'for (j = 3; j < 8; j -= 1) does not exit: "j -= 1" leaves "j" at -16777216 in f32.',
    ],
    [
      'let j = f32(3); j < 8; j += 0',
      'for (j = 3; j < 8; j += 0) does not exit: "j += 0" leaves "j" at 3 in f32.',
    ],
    [
      'let j = 1.; j < 8.; j *= 1.',
      'for (j = 1; j < 8; j *= 1) does not exit: "j *= 1" leaves "j" at 1 in f32.',
    ],
    [
      'let j = f32(3); j < 8; j *= -1',
      'for (j = 3; j < 8; j *= -1) does not exit: "j *= -1" moves "j" between 3 and -3.',
    ],
    [
      'let j = f32(3); j < 8; j /= -1',
      'for (j = 3; j < 8; j /= -1) does not exit: "j /= -1" moves "j" between 3 and -3.',
    ],
    [
      'let j: f32 = 2.; j > 1.; j *= 2.',
      'for (j = 2; j > 1; j *= 2) does not exit: "j *= 2" leaves "j" at Infinity in f32.',
    ],
    [
      'let j = f64(2); j > 1; j *= 2',
      'for (j = 2; j > 1; j *= 2) does not exit: "j *= 2" leaves "j" at Infinity in f64.',
    ],
    ['let j = f32(BIG), k = 0; j < 16777220; j++, k++', AT_START],
    ['let k = 0, j = f32(BIG); j < 16777220; k++, j++', AT_START],
    ['let j = f32(BIG), k = 0; j < 16777220; j++', AT_START],
  ])('refuses for (%s)', (header, sentence) => {
    refuses(`for (${header}) { a += 1.; }`, sentence);
  });

  it('refuses a factor that shrinks an f32 counter away from its bound', () => {
    const factor = program('for (let j = f32(1); j < 8; j *= 0.75) { a += 1.; }');
    const { compiler, editor } = bothHalves(factor);
    expect(compiler).toEqual([
      expect.stringMatching(/^typeshade TS8007: for \(j = 1; j < 8; j \*= 0\.75\) does not exit: /),
    ]);
    expect(editor).toEqual(compiler);
  });

  it.each([
    ['for (let j = f32(3); j < 8.; j += 1.) { a += 1.; }', 5],
    ['for (let j = 0.; j < 1.; j += 0.25) { a += 1.; }', 4],
    ['for (let j = f32(16777215); j < BIG; j++) { a += 1.; }', 1],
    ['for (let j = f32(BIG); j < BIG; j++) { a += 1.; }', 0],
    ['for (let j = f32(BIG); j < 16777220; j++) { a += 1.; if (a >= 3.) { break; } }', 3],
    ['for (let j = f32(BIG); j < 16777224; j += 2) { a += 1.; j += 2.; }', 2],
    ['for (let j = f32(3); j < 8; j -= 1) { a += 1.; [j, a] = [j + 2., a]; }', 5],
    [
      'for (let j = f32(3); j < 8; j -= 1) { a += 1.; const up = (): void => { j += 2.; }; up(); }',
      5,
    ],
    ['for (let j = f32(3); j > -8; j *= -3) { a += 1.; }', 1],
  ])('takes the loop that ends, with the value of TypeScript: %s', (loop, value) => {
    takesTypeScriptValue(loop, value);
  });

  const integers = (sentence: string): string =>
    `Count in an integer: start the counter with ${sentence.includes('= -') ? 'i32(...)' : 'i32(...) or u32(...)'}.`;

  it.each([
    [
      'let j = f32(16777200); j < 16777217; j++',
      'for (j = 16777200; j < 16777217; j += 1) runs 16 times in f32 and 17 times as written: the bound is 16777216 in f32, not 16777217.',
    ],
    [
      'let j = f32(-16777200); j > -16777217; j--',
      'for (j = -16777200; j > -16777217; j -= 1) runs 16 times in f32 and 17 times as written: the bound is -16777216 in f32, not -16777217.',
    ],
    [
      'let j: f32 = 16777215.; j < BIG + 3; j += 2',
      'for (j = 16777215; j < 16777219; j += 2) runs 3 times in f32 and 2 times as written: the bound is 16777220 in f32, not 16777219.',
    ],
    [
      'let j: f32 = 16777215.; j < 16777240; j += 3',
      'for (j = 16777215; j < 16777240; j += 3) runs 7 times in f32 and 9 times as written: f32 does not hold every value of "j".',
    ],
    [
      'let j: f32 = 16777208.; j < f32(BIG) + 1 + 1; j++',
      'for (j = 16777208; j < 16777218; j += 1) runs 8 times in f32 and 10 times as written: the bound is 16777216 in f32, not 16777218.',
    ],
    [
      'let j = f32(16777208); j < Math.max(f32(BIG) + 1, 0) + 1; j++',
      'for (j = 16777208; j < 16777218; j += 1) runs 8 times in f32 and 10 times as written: the bound is 16777216 in f32, not 16777218.',
    ],
    [
      'let j: f32 = 16777208.; j < CAST; j += 1.',
      'for (j = 16777208; j < 16777218; j += 1) runs 8 times in f32 and 10 times as written: the bound is 16777216 in f32, not 16777218.',
    ],
    [
      'let j = f32(16777208); j < Math.max(CAST, 1.); j++',
      'for (j = 16777208; j < 16777218; j += 1) runs 8 times in f32 and 10 times as written: the bound is 16777216 in f32, not 16777218.',
    ],
    [
      'let j = f32(16777200); j < f32(16777216) + 1 + 1; j++',
      'for (j = 16777200; j < 16777218; j += 1) runs 16 times in f32 and 18 times as written: the bound is 16777216 in f32, not 16777218.',
    ],
    [
      'let j = f32(16777200); j < 2 ** 24 + 1; j++',
      'for (j = 16777200; j < 16777217; j += 1) runs 16 times in f32 and 17 times as written: the bound is 16777216 in f32, not 16777217.',
    ],
    [
      'let j = f32(BIG); j != 16777217; j += 2',
      'for (j = 16777216; j != 16777217; j += 2) runs 0 times in f32 and without an end as written: the bound is 16777216 in f32, not 16777217.',
    ],
    [
      'let j = f64(0); j < f64(f32(16777216) + 1.) - 16777210; j++',
      'for (j = 0; j < 7; j += 1) runs 6 times in f64 and 7 times as written: the bound is 6 in f32, not 7.',
    ],
    [
      'let j: f32 = 16777216.; j < 16777220; j += (f32(BIG) + 3) - (f32(BIG) + 2)',
      'for (j = 16777216; j < 16777220; j += 1) runs 2 times in f32 and 4 times as written: the step is 2 in f32, not 1.',
    ],
  ])('refuses a loop of whole numbers that f32 counts otherwise: for (%s)', (header, sentence) => {
    refuses(`for (${header}) { a += 1.; }`, `${sentence} ${integers(sentence)}`);
  });

  it('reads a bound of written numbers as one value, which f32 cannot step to', () => {
    refuses(
      'for (let j = f32(16777208); j < LARGER + 0.; j++) { a += 1.; }',
      'for (j = 16777208; j < 16777218; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    );
  });

  it.each([
    ['for (let j = f32(16777200); j < 16777216; j++) { a += 1.; }', 16],
    ['for (let j = f32(16777200); j < 16777218; j += 2) { a += 1.; }', 9],
    ['for (let j = f32(BIG); j <= 16777217; j += 2) { a += 1.; }', 1],
    ['for (let j = 16777200; j < 16777217; j++) { a += 1.; }', 17],
    ['for (let j = i32(16777200); j < 16777217; j++) { a += 1.; }', 17],
    ['for (let j = u32(16777200); j < 16777217; j++) { a += 1.; }', 17],
    ['for (let j = f32(16777200); j < 16777208; j += 1) { a += 1.; }', 8],
    ['for (let j = f32(8388600); j < 8388608; j += 0.5) { a += 1.; }', 16],
    ['for (let j: f32 = 16777210.; j < f32(16777217); j++) { a += 1.; }', 6],
    ['for (let j: f32 = 16777210.; j < Math.abs(-f32(16777217.)); j++) { a += 1.; }', 6],
    ['const n = f32(16777217); for (let j: f32 = 16777210.; j < n; j++) { a += 1.; }', 6],
    ['for (let j: f32 = 16777210.; j < ROUNDED; j++) { a += 1.; }', 6],
    ['for (let j = f32(16777217); j < 16777220; j += 2) { a += 1.; }', 2],
    ['for (let j: f32 = 0.; j < 3. + NOTHING; j++) { a += 1.; }', 3],
    [
      'const k = 5.; for (let j: f64 = f64(f32(BIG) + k); j < f64(f32(BIG) + 5.) + 5.; j += 1.) { a += 1.; }',
      5,
    ],
  ])('takes the neighbour that counts as written: %s', (loop, value) => {
    takesTypeScriptValue(loop, value);
  });

  it('refuses a header over a local copy of a module const that f32 rounds', () => {
    const sentence =
      'for (j = 16777208; j < 16777218; j += 1) runs 8 times in f32 and 10 times as written: the bound is 16777216 in f32, not 16777218.';
    refuses(
      'const s = CAST; for (let j = f32(16777208); j < s; j++) { a += 1.; }',
      `${sentence} ${integers(sentence)}`,
    );
  });

  it.each([
    ['for (let j: f32 = 1024.; j > 0.; j /= 2.) { a += 1.; }', 160],
    ['const k = 0.7; for (let i = 0; i < 10; i += i32(f32(k) * 10.) - 6) { a += 1.; }', 10],
  ])('takes a header that divides, or an i32 step that f32 rounds: %s', (loop, trips) => {
    expect(valuesOf(program(loop))).toEqual([trips, trips, trips]);
  });

  it.each([
    [
      'let j: f32 = 0.; j < 1e10; j += 1e9',
      'for (j = 0; j < 10000000000; j += 1000000000) runs 11 times in f32 and 10 times as written: f32 does not hold every value of "j".',
    ],
    [
      'let j: f32 = 4294967040.; j < 4294967041.; j += 1024.',
      'for (j = 4294967040; j < 4294967041; j += 1024) runs 0 times in f32 and 1 time as written: the bound is 4294967040 in f32, not 4294967041. Count in an integer: start the counter with u32(...).',
    ],
  ])('names only an integer type that holds the numbers: for (%s)', (header, sentence) => {
    refuses(`for (${header}) { a += 1.; }`, sentence);
  });

  it('takes a step of a decimal fraction, whose count Rule 1.3 lets f32 round', () => {
    const source = program('for (let j = 0.; j < 1.; j += 0.1) { a += 1.; }');
    expect(typeScriptValue(source)).toBe(11);
    expect(valuesOf(source)).toEqual([10, 10, 10]);
  });

  const PAST_BIG =
    'for (j = 16777208; j < 16777218; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.';

  it.each([
    [
      'a step',
      'for (let j: f32 = 16777216.; j < 16777220; j += (BIG + 3) - (BIG + 2)) { a += 1.; }',
      AT_START,
    ],
    [
      'a local const',
      'const s = BIG + 1 + 1; for (let j: f32 = 16777208.; j < s; j++) { a += 1.; }',
      PAST_BIG,
    ],
    [
      'an annotated local const',
      'const s: f32 = BIG + 1. + 1.; for (let j = f32(16777208); j < s; j++) { a += 1.; }',
      PAST_BIG,
    ],
    [
      'a negated local const',
      'const s: f32 = -(BIG + 1. + 1.); for (let j = f32(16777208); j < -s; j++) { a += 1.; }',
      PAST_BIG,
    ],
    [
      'a step held in a local const',
      'const s = BIG - 16777215; for (let j = f32(BIG); j < 16777220; j += s) { a += 1.; }',
      AT_START,
    ],
  ])('refuses a loop that never ends over %s, which holds its written value', (_, loop, text) => {
    refuses(loop, text);
  });

  it('reads a local const written as a number, and a module one', () => {
    refuses(
      'const end = 16777220.; for (let j = f32(16777216); j < end; j++) { a += 1.; }',
      AT_START,
    );
  });

  it.each([
    '{ let j = 0.; j += 1.; a += j; }',
    'const f = (j: f32): f32 => { let q = j; q += 1.; return q; }; a += f(1.);',
  ])('refuses a stuck loop whose body writes another name: %s', (body) => {
    refuses(`for (let j = f32(16777216); j < 16777220; j++) { ${body} }`, AT_START);
  });

  it.each([
    ['let j = f32(BIG); j < f32(BIG) / 1 + 4; j++', AT_START],
    ['let j = f32(BIG); j < QUOTIENT; j++', AT_START],
    [
      'let j = f32(BIG); j < f32(33554440) % 33554432 + BIG; j++',
      'for (j = 16777216; j < 16777224; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
    [
      'let j = f32(0); j < Math.sqrt(1e20); j++',
      'for (j = 0; j < 10000000000; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
    [
      'let j = f32(0); j < Math.max(1. / 0., 2) - 2; j++',
      'for (j = 0; j < Infinity; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
    [
      'let j: f32 = 1. / ZERO; j > 0.; j -= 1.',
      'for (j = Infinity; j > 0; j -= 1) does not exit: "j -= 1" leaves "j" at Infinity in f32.',
    ],
    [
      'let j: f32 = 0.; j !== ZERO / ZERO; j += 1.',
      'for (j = 0; j != NaN; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
    [
      'let j = f32(0); j < 1. / 0.; j++',
      'for (j = 0; j < Infinity; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.',
    ],
  ])('refuses a stuck loop over a quotient, a remainder or a builtin: for (%s)', (header, text) => {
    refuses(`for (${header}) { a += 1.; }`, text);
  });

  it.each([
    ['for (let j = f32(0); j < f32(100) / 4; j++) { a += 1.; }', 25],
    ['for (let j = f32(0); j < 10 / 3; j++) { a += 1.; }', 4],
    ['for (let j = f32(0); j < Math.sqrt(49.); j++) { a += 1.; }', 7],
  ])('takes a header over a quotient or a builtin that ends: %s', (loop, value) => {
    takesTypeScriptValue(loop, value);
  });

  it('refuses a stuck loop whose body reads the counter only as an index', () => {
    refuses(
      'const ys: array<f32, 4> = [0., 0., 0., 0.]; for (let j = f32(BIG); j < 16777220; j++) { ys[u32(j) % 4] = 1.; }',
      AT_START,
    );
  });
});
