import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { withSharedApi } from './program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const typed = (body: string): string =>
  `"use typeshade";\nexport function t(p: f32, j: i32): f32 {\n  ${body}\n}\n`;
const untyped = (body: string): string =>
  `"use typeshade";\nexport function t(p: f32): f32 {\n  ${body}\n}\n`;

const typeScriptValue = (source: string, args: readonly number[]): number => {
  const js = withSharedApi((api) =>
    api.transpileModule(source.replace('export ', ''), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers = 'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0;\n';
  return new Function(`${helpers}${js}\nreturn t(${args.join(', ')});`)() as number;
};

const valuesAt = (source: string, args: readonly number[]): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), {
      precision: 'f32',
    });
    return (cpu.fns['t'] as (...a: readonly number[]) => number)(...args);
  });
};

const wrappedI32 = (j: number): number => (((j << 30) + (j << 30)) | 0) % 3;

const unproven = (subject: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${subject}" agree, ` +
  `so the "%" does not say which value it means. Write "i32(${subject})" for the i32 value.`;

const ISSUE = 'let b = j << 30;\n  b = b + b;\n  return f32(b % 3);';

describe('issue 2178: a shift of a typed i32 starts no tree, and its sum wraps as an i32 (Rule 5.1, §1.8)', () => {
  it('the program of the issue is taken in both halves, and b is an i32 to the editor', () => {
    const halves = bothTake(typed(ISSUE));
    expect(halves.hover('b = b')).toContain('let b: i32');
  });

  it.each([[1], [3], [-1], [0]])('with j = %d it gives the wrapped i32 remainder', (j) => {
    const want = wrappedI32(j);
    expect(valuesAt(typed(ISSUE), [0, j])).toEqual([want, want, want]);
  });

  it('a value TypeScript reads in f64 differs only where the i32 sum wraps', () => {
    expect(valuesAt(typed(ISSUE), [0, 1])).toEqual([-2, -2, -2]);
    expect(typeScriptValue(typed(ISSUE), [0, 1])).toBe(2);
    const agreed = typeScriptValue(typed(ISSUE), [0, 3]);
    expect(valuesAt(typed(ISSUE), [0, 3])).toEqual([agreed, agreed, agreed]);
  });

  it.each([
    ['a typed local', 'let j: i32 = 1;\n  '],
    ['a typed const', 'const j: i32 = 1;\n  '],
    ['a conversion', 'let j = i32(1);\n  '],
  ])('an operand of a written type through %s starts no tree either', (_, pre) => {
    const source = untyped(pre + ISSUE);
    expect(valuesAt(source, [0])).toEqual([-2, -2, -2]);
  });

  it.each([
    [
      'a tree joined to the typed operand by a bit operator',
      'let a = 1 << 30;\n  let b = a | j;\n  b = b + b;\n  return f32(b % 3);',
      0,
      1,
    ],
    [
      'an accumulator typed only by its peer',
      'let s = 0;\n  s += j << 30;\n  s += j << 30;\n  return f32(s % 3);',
      -2,
      2,
    ],
  ])('%s keeps the i32 arithmetic and is taken', (_, body, wrapped, typeScript) => {
    const source = typed(body);
    expect(valuesAt(source, [0, 1])).toEqual([wrapped, wrapped, wrapped]);
    expect(typeScriptValue(source, [0, 1])).toBe(typeScript);
  });

  it.each([
    ['an untyped local', `let j = 1;\n  ${ISSUE}`],
    ['an untyped const', `const j = 1;\n  ${ISSUE}`],
    ['a written number', 'let b = 1 << 30;\n  b = b + b;\n  return f32(b % 3);'],
    ['a compound assignment', 'let j = 1;\n  let b = j << 30;\n  b += b;\n  return f32(b % 3);'],
  ])('the same program over %s starts an i32 tree and is refused with i32(b)', (_, body) => {
    const source = untyped(body);
    bothRefuse(source, 'TS8003', unproven('b'));
    const edited = source.replace('f32(b % 3)', 'f32(i32(b) % 3)');
    const want = typeScriptValue(edited, [0]);
    expect(want).toBe(-2);
    expect(valuesAt(edited, [0])).toEqual([want, want, want]);
  });

  it('the sum written inline over an untyped shift is refused with i32(b + b)', () => {
    const source = untyped('let j = 1;\n  let b = j << 30;\n  return f32((b + b) % 3);');
    bothRefuse(source, 'TS8003', unproven('b + b'));
    const edited = source.replace('f32((b + b) % 3)', 'f32(i32(b + b) % 3)');
    expect(valuesAt(edited, [0])).toEqual([-2, -2, -2]);
    expect(typeScriptValue(edited, [0])).toBe(-2);
  });
});
