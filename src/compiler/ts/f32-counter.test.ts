// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (loop: string): string => `"use typeshade";
const EIGHT = 8;
const BIG = 16777216;
const TENTH = 0.1;
declare const xs: storage<array<f32>>;
function hi(a: i32): i32 { return a; }
export function t(vi: u32, ii: i32, x: f32): f32 {
  let a = 0.;
  ${loop}
  return a;
}`;

const typeScriptValue = (source: string): number => {
  const js = ts.transpileModule(source.replace('export ', ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const helpers = 'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0;\n';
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
    '3 as f32',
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
    'for (j = 16777216; j < 16777220; j += 1) does not exit: at 16777216, "j += 1" rounds back to 16777216 in f32.';

  it.each([
    ['let j = f32(16777216); j < 16777220; j++', AT_START],
    ['let j = f32(BIG); j < 16777220; j++', AT_START],
    ['let j = 16777216.0; j < 16777220; j++', AT_START],
    ['let j: f32 = 16777216.; j < 16777220.; j += 1.', AT_START],
    ['let j: f32 = BIG; 16777220. > j; j = 1. + j', AT_START],
    [
      'let j = f32(0); j < 100000000; j++',
      'for (j = 0; j < 100000000; j += 1) does not exit: at 16777216, "j += 1" rounds back to 16777216 in f32.',
    ],
    [
      'let j = f32(3); j <= 16777217; j++',
      'for (j = 3; j <= 16777217; j += 1) does not exit: at 16777216, "j += 1" rounds back to 16777216 in f32.',
    ],
    [
      'let j = f32(16777220); j > 16777210; j--',
      'for (j = 16777220; j > 16777210; j -= 1) does not exit: at 16777220, "j -= 1" rounds back to 16777220 in f32.',
    ],
    [
      'let j = f32(0); j !== 1; j += TENTH',
      'for (j = 0; j != 1; j += 0.1) does not exit: at 2097152, "j += 0.1" rounds back to 2097152 in f32.',
    ],
    [
      'let j = f32(3); j < 8; j--',
      'for (j = 3; j < 8; j -= 1) does not exit: at -16777216, "j -= 1" rounds back to -16777216 in f32.',
    ],
    [
      'let j = f32(3); j < 8; j += 0',
      'for (j = 3; j < 8; j += 0) does not exit: at 3, "j += 0" rounds back to 3 in f32.',
    ],
    [
      'let j = 1.; j < 8.; j *= 1.',
      'for (j = 1; j < 8; j *= 1) does not exit: at 1, "j *= 1" rounds back to 1 in f32.',
    ],
  ])('refuses for (%s)', (header, sentence) => {
    refuses(`for (${header}) { a += 1.; }`, sentence);
  });

  it.each([
    'for (let j = f32(3); j < 8.; j += 1.) { a += 1.; }',
    'for (let j = 0.; j < 1.; j += 0.25) { a += 1.; }',
    'for (let j = f32(16777215); j < BIG; j++) { a += 1.; }',
    'for (let j = f32(BIG); j < BIG; j++) { a += 1.; }',
    'for (let j = f32(BIG); j < 16777220; j++) { a += 1.; if (a > 3.) { break; } }',
    'for (let j = f32(BIG); j < 16777220; j++) { a += 1.; j += 2.; }',
    'for (let j = f32(BIG); j < 16777220; j++) { a += 1.; [j, a] = [j + 2., a]; }',
    'for (let j = f32(BIG); j < 16777220; j++) { a += 1.; const skip = (): void => { j += 2.; }; skip(); }',
  ])('takes the loop that ends: %s', (loop) => {
    for (const value of valuesOf(program(loop))) expect(value).toBeGreaterThanOrEqual(0);
  });

  it('refuses a stuck loop whose body reads the counter only as an index', () => {
    refuses(
      'const ys: array<f32, 4> = [0., 0., 0., 0.]; for (let j = f32(BIG); j < 16777220; j++) { ys[u32(j) % 4] = 1.; }',
      AT_START,
    );
  });
});
