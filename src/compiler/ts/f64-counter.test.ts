// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { withSharedApi } from './program/session.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (loop: string): string => `"use typeshade";
const BIG = 16777216;
const TENTH: f64 = 0.1;
declare const xs: storage<array<f32>>;
function hi(a: i32): i32 { return a; }
export function t(ii: i32, x: f32): f32 {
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
  const helpers = 'const f32 = Math.fround, f64 = Number, i32 = (x) => x | 0;\n';
  return new Function(`${helpers}${js}\nreturn t(5, 2);`)() as number;
};

const takesTypeScriptValue = (loop: string, value: number): void => {
  const source = program(loop);
  expect(typeScriptValue(source)).toBe(value);
  const { module } = bothTake(source).result;
  const values = LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly number[]) => number)(5, 2);
  });
  expect(values).toEqual([value, value, value]);
};

describe('a for counter started by an f64 conversion is an f64 (Rule 7.5, #2561)', () => {
  it.each(['f64(3)', '(f64(3))', '+f64(3)', 'f64(3) as f64', '<f64>f64(3)', 'f64(3)!'])(
    'let j = %s counts in f64 and gives the value of TypeScript',
    (start) => {
      const loop = `for (let j = ${start}; j < 8; j++) { a += f32(j / 2); }`;
      takesTypeScriptValue(loop, 12.5);
      const halves = bothTake(program(loop));
      expect(halves.hover('j =')).toContain('let j: f64');
      expect(halves.result.wgsl).toContain('for (var j: vec2<f32> = vec2<f32>(3.0, 0.0);');
    },
  );

  it.each([
    ['a step of 0.5', 'for (let j = f64(3); j < 5; j += 0.5) { a += f32(j); }', 15],
    ['a decrease', 'for (let j = f64(8); j > 3; j--) { a += f32(j / 2); }', 15],
    ['a factor', 'for (let j = f64(3); j < 20; j *= 2) { a += f32(j / 2); }', 10.5],
    ['a second name', 'for (let j = f64(3), k = 0; j < 8; j++, k++) { a += f32(j / 2); }', 12.5],
    ['a bound past 2^24', 'for (let j = f64(BIG); j < 16777220; j++) { a += 1.; }', 4],
    ['a step that f32 rounds', 'for (let j = f64(0); j < 1; j += 0.1) { a += 1.; }', 11],
    ['a decrease that f32 rounds', 'for (let j = f64(1); j > 0; j -= 0.1) { a += 1.; }', 11],
    ['an exact landing', 'for (let j = f64(0); j !== 0.5; j += 0.1) { a += 1.; }', 5],
    ['a factor that f32 rounds', 'for (let j = f64(1); j !== 1.1; j *= 1.1) { a += 1.; }', 1],
    ['a start that is no integer', 'for (let j = f64(0.1); j < 1; j += 0.1) { a += 1.; }', 10],
    ['a named step', 'for (let j = f64(0); j < 1; j += TENTH) { a += 1.; }', 11],
    ['an annotated counter', 'for (let j: f64 = 3; j < 8; j++) { a += f32(j / 2); }', 12.5],
    [
      'a body that leaves',
      'for (let j = f64(3); j < 8; j--) { a += 1.; if (a >= 4.) { break; } }',
      4,
    ],
    ['a body that steps', 'for (let j = f64(3); j < 8; j--) { a += 1.; j += 2; }', 5],
  ])('runs %s as TypeScript runs it', (_, loop, value) => {
    takesTypeScriptValue(loop, value);
  });
});

describe('what an f64 counter costs an author, each with a sentence (OD-13)', () => {
  it.each([
    ['j < 8', 'a += xs[j];', 'Index must be i32 or u32.'],
    ['j < 8', 'a += f32(hi(j));', 'Argument 1 of "hi" type mismatch.'],
    [
      'j < ii',
      'a += 1.;',
      'Type mismatch: cannot compare f64 and i32 — no implicit int/float conversion. ' +
        'Cast explicitly: f64(intVal) or i32(floatVal) / u32(floatVal).',
    ],
  ])('for (let j = f64(0); %s; j++) { %s } is refused', (condition, body, sentence) => {
    bothRefuse(program(`for (let j = f64(0); ${condition}; j++) { ${body} }`), 'TS8003', sentence);
  });

  it.each(['ii', 'i32(1)'])('refuses the step %s with a sentence in both halves', (step) => {
    const annotated = bothHalves(program(`for (let j: f64 = 0; j < 8; j += ${step}) { a += 1.; }`));
    const started = bothHalves(program(`for (let j = f64(0); j < 8; j += ${step}) { a += 1.; }`));
    expect(started.compiler).toEqual([expect.stringContaining('TS8003')]);
    expect(started.compiler).toEqual(annotated.compiler);
    expect(started.editor).toEqual(started.compiler);
  });

  it('runs a kernel loop on the CPU with TS8070 in both halves', () => {
    const halves = bothHalves(`"use typeshade";
export function twice(src: array<f32>, out: array<f32>) {
  for (let i = f64(0); i < 64; i++) { out[u32(f32(i))] = src[u32(f32(i))] * 2.0; }
}`);
    expect(halves.compiler).toEqual([]);
    const warnings = halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);
    expect(warnings).toEqual([expect.stringContaining('TS8070')]);
    expect(halves.editor).toEqual(warnings);
  });
});

describe('an f64 header that never ends is TS8007 (Rule 7.5)', () => {
  it.each([
    [
      'let j = f64(3); j < 8; j--',
      'for (j = 3; j < 8; j -= 1) does not exit: "j -= 1" leaves "j" at -9007199254740992 in f64.',
    ],
    [
      'let j = f64(3); j < 8; j += 1 / 3 - 1 / 3',
      'for (j = 3; j < 8; j += 0) does not exit: "j += 0" leaves "j" at 3 in f64.',
    ],
    [
      'let j: f64 = 3; j < 8; j += 0',
      'for (j = 3; j < 8; j += 0) does not exit: "j += 0" leaves "j" at 3 in f64.',
    ],
    [
      'let j = f64(3), k = 0; j < 8; j--, k++',
      'for (j = 3; j < 8; j -= 1) does not exit: "j -= 1" leaves "j" at -9007199254740992 in f64.',
    ],
    [
      'let j = f64(BIG); j > 8; j++',
      'for (j = 16777216; j > 8; j += 1) does not exit: "j += 1" leaves "j" at 9007199254740992 in f64.',
    ],
    [
      'let j = f64(3); j < 8; j *= -1',
      'for (j = 3; j < 8; j *= -1) does not exit: "j *= -1" moves "j" between 3 and -3.',
    ],
    [
      'let j = f64(0); j !== 1; j += 0.1',
      'for (j = 0; j != 1; j += 0.1) does not exit: "j += 0.1" leaves "j" at 1125899906842624 in f64.',
    ],
    [
      'let j: f64 = 9007199254740992; j < 9007199254740996; j++',
      'for (j = 9007199254740992; j < 9007199254740996; j += 1) does not exit: "j += 1" leaves "j" at 9007199254740992 in f64.',
    ],
  ])('refuses for (%s)', (header, sentence) => {
    bothRefuse(program(`for (${header}) { a += 1.; }`), 'TS8007', sentence);
  });
});
