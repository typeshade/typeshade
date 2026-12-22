import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (classes: string, call: string): string => `"use typeshade"
${classes}
export function t(): f32 { return ${call}; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const typeScriptValue = (source: string): number => {
  const script = source
    .split('\n')
    .filter((line) => !line.startsWith('@fragment') && !line.startsWith('"use'))
    .join('\n')
    .replace('export ', '');
  const js = ts.transpileModule(script.replace(/array<[^>]*>/g, 'array'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, array = (...xs) => xs;\n';
  return new Function(`${helpers}${js}\nreturn t();`)() as number;
};

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as () => number
    )(),
  );
};

const growing = (self: string): string =>
  `<T>(x: T, n: i32): f32 { if (n <= 0) { return 1.; } return ${self}<array<T, 1>>(array<T, 1>(x), n - 1); }`;

const ENDLESS = (name: string): string =>
  `"${name}" calls itself with new type arguments each time, so there is no last copy of it to compile. Call it with the type arguments it has, or with ones that repeat (Rule 8.9).`;

describe('a generic function that calls itself at an ever larger type (issue 2582, Rule 8.9)', () => {
  it.each([
    ['a function of the file', `function a${growing('a')}`, 'a(1., 1)', 'a'],
    ['a method', `class C { a${growing('this.a')} }`, 'new C().a(1., 1)', 'C.a'],
    ['a static method', `class C { static a${growing('this.a')} }`, 'C.a(1., 1)', 'C.a'],
    [
      'a local function',
      `function z(): f32 { function a${growing('a')} return a(1., 1); }`,
      'z()',
      'a',
    ],
    [
      'two functions that call each other',
      `function a${growing('b')}\nfunction b${growing('a')}`,
      'a(1., 1)',
      'a',
    ],
  ])('%s is refused once in both halves', (_, functions, call, name) => {
    bothRefuse(program(functions, call), 'TS8031', ENDLESS(name));
  });

  it('is refused at each of two growing calls, and ends', () => {
    bothRefuse(
      program(
        'function a<T>(x: T, n: i32): f32 { if (n <= 0) { return 1.; } return a<array<T, 1>>(array<T, 1>(x), n - 1) + a<array<T, 3>>(array<T, 3>(x, x, x), n - 1); }',
        'a(1., 1)',
      ),
      'TS8031',
      [ENDLESS('a'), ENDLESS('a')],
    );
  });

  it.each([
    [
      'that swaps its type arguments',
      'function s<T, U>(x: T, y: U, n: i32): i32 { if (n <= 0) { return 5; } return s<U, T>(y, x, n - 1); }',
      'f32(s(1., u32(2), 3))',
      5,
    ],
    [
      'that settles on one type',
      'function a<T extends f32 | u32>(x: T, n: i32): f32 { if (n <= 0) { return f32(x); } return a<f32>(f32(x) * 2., n - 1); }',
      'a(u32(3), 2)',
      12,
    ],
    [
      'that is local and settles on one type',
      'function z(): f32 { const a = <T extends f32 | u32>(x: T, n: i32): f32 => { if (n <= 0) { return f32(x); } return a<f32>(f32(x) * 2., n - 1); }; return a(u32(3), 2); }',
      'z()',
      12,
    ],
  ])('one %s compiles', (_, functions, call, want) => {
    const source = program(functions, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });
});
