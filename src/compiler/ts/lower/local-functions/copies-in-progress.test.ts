import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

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
  const values = 'const vec2 = (...xs) => xs, vec3 = vec2;\n';
  const js = withSharedApi((api) =>
    api.transpileModule(script.replace(/(?<![<\w])array<[^(;=]*?>(?=\()/g, 'array'), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, array = (...xs) => xs;\n';
  return new Function(`${helpers}${values}${js}\nreturn t();`)() as number;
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

const ENDLESS_LOCAL =
  '"a" calls itself, with a type made anew for each call, so there is no last copy of it to compile. This is not supported yet (change 0163).';

describe('a generic function that calls itself at an ever larger type (issue 2582, Rule 8.9)', () => {
  it.each([
    ['a function of the file', `function a${growing('a')}`, 'a(1., 1)', 'a'],
    ['a method', `class C { a${growing('this.a')} }`, 'new C().a(1., 1)', 'C.a'],
    ['a static method', `class C { static a${growing('this.a')} }`, 'C.a(1., 1)', 'C.a'],
    [
      'two functions that call each other',
      `function a${growing('b')}\nfunction b${growing('a')}`,
      'a(1., 1)',
      'a',
    ],
  ])('%s is refused once in both halves', (_, functions, call, name) => {
    bothRefuse(program(functions, call), 'TS8031', ENDLESS(name));
  });

  it.each([
    ['its type grows', growing('a')],
    [
      'its zero value grows',
      '<T>(x: T, n: i32): f32 { if (n <= 0) { return 1.; } return a<array<T, 3>>(array<T, 3>(), n - 1); }',
    ],
  ])('a local function is refused once in both halves where %s', (_, inside) => {
    bothRefuse(
      program(`function z(): f32 { function a${inside} return a(1., 1); }`, 'z()'),
      'TS8031',
      ENDLESS_LOCAL,
    );
  });

  it('a method that hands its own literal to itself is refused once in both halves', () => {
    const literal = (value: string): string => `const o = { m(): f32 { return ${value}; } };`;
    bothRefuse(
      program(
        `interface M { m(): f32 }\nclass K { v: f32 = 1.; h<T extends M>(x: T, n: i32): f32 { if (n <= 0) { return x.m(); } ${literal('2.')} return this.h(o, n - 1); } }\nfunction z(): f32 { ${literal('1.')} return new K().h(o, 1); }`,
        'z()',
      ),
      'TS8031',
      '"K.h" calls itself, with a type that holds an object literal made anew for each call, so there is no last copy of it to compile. This is not supported yet (change 0163). Give the literal an interface as its written type: const o: M = { … }.',
    );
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

  it('is refused at the end of a long cycle, and where the zero value grows', () => {
    const cycle = Array.from(
      { length: 20 },
      (_, i) => `function g${String(i)}${growing(`g${String((i + 1) % 20)}`)}`,
    ).join('\n');
    bothRefuse(program(cycle, 'g0(1., 1)'), 'TS8031', ENDLESS('g0'));
    bothRefuse(
      program(
        'function a<T>(x: T, n: i32): f32 { if (n <= 0) { return 1.; } return a<array<T, 3>>(array<T, 3>(), n - 1); }',
        'a(1., 1)',
      ),
      'TS8031',
      ENDLESS('a'),
    );
  });

  it('is taken where a union with a member it has gives the same union', () => {
    const source = program(
      'function a<T>(n: i32): f32 { if (n <= 0) { return 1.; } return a<T | f32>(n - 1) + 1.; }',
      'a<u32>(3)',
    );
    expect(typeScriptValue(source)).toBe(4);
    expect(valuesAt(source)).toEqual([4, 4, 4]);
  });

  it.each([
    ['an optional element', 'array<T | undefined, 1>'],
    ['a list of a union', 'array<T | f32, 1>'],
  ])('is refused where the type grows through %s', (_, type) => {
    bothRefuse(
      program(
        `function a<T>(n: i32): f32 { if (n <= 0) { return 1.; } return a<${type}>(n - 1); }`,
        'a<u32>(1)',
      ),
      'TS8031',
      ENDLESS('a'),
    );
  });

  it.each([
    [
      'with 36 sets of type arguments',
      'function a<A, B>(x: A, y: B, n: i32): f32 { if (n <= 0) { return 1.; } return a<B, f32>(y, 1., n - 1) + a<B, u32>(y, u32(1), n - 1) + a<B, i32>(y, i32(1), n - 1) + a<B, bool>(y, true, n - 1) + a<B, vec2>(y, vec2(1., 1.), n - 1) + a<B, vec3>(y, vec3(1., 1., 1.), n - 1); }',
      'a(1., 1., 1)',
      6,
    ],
    [
      'that is local and swaps its type arguments',
      'function z(): f32 { let k = 3.; function s<T extends f32 | u32, U extends f32 | u32>(x: T, y: U, n: i32): f32 { if (n <= 0) { return f32(x) * 10. + f32(y) + k; } return s<U, T>(y, x, n - 1); } k = 4.; return s(1.5, u32(2), 3) + s(u32(3), 1., 2) * 100.; }',
      'z()',
      3525.5,
    ],
    [
      'at seven written types, each nested deeper',
      `function a<T>(n: i32): i32 { if (n <= 0) { return 1; } return ${[1, 2, 3, 4, 5, 6, 7]
        .map((levels) => `a<${'array<'.repeat(levels)}f32${', 1>'.repeat(levels)}>(n - 1)`)
        .join(' + ')}; }`,
      'f32(a<f32>(1))',
      7,
    ],
    [
      'that is local, takes a number and is called from an arrow function it hands on',
      'function ap(f: (y: f32) => f32): f32 { return f(1.); }\nfunction z(p: f32): f32 { function a(x: number, n: i32): f32 { if (n <= 0) { return f32(x) + p; } return ap((y: f32): f32 => a(y, n - 1) + f32(x)); } return a(2., 2); }',
      'z(3.)',
      7,
    ],
    [
      'through two local ones, of which the later one reads a parameter',
      'function z(p: f32): f32 { function a(x: number, n: i32): f32 { if (n <= 0) { return f32(x); } return b(x, n - 1); } function b(x: number, n: i32): f32 { if (n <= 0) { return f32(x) + p; } return a(x, n - 1) + 1.; } return a(1.5, 4); }',
      'z(3.)',
      3.5,
    ],
    [
      'that is local and takes a number',
      'function z(p: f32): f32 { const h = p * 2.; function a(x: number, n: i32): f32 { if (n <= 0) { return x + h; } return b(x, n - 1) + 1.; } const b = (x: number, n: i32): f32 => { if (n <= 0) { return x; } return b(x, n - 1) + 10.; }; return a(1.5, 3) + a(2., 0); }',
      'z(4.)',
      32.5,
    ],
    [
      'that is local and calls another local one that calls it',
      'function z(): f32 { function a<T extends f32 | u32>(x: T, n: i32): f32 { if (n <= 0) { return f32(x) + 1.; } return b<T>(x, n - 1); } function b<T extends f32 | u32>(x: T, n: i32): f32 { if (n <= 0) { return f32(x) + 2.; } return a<T>(x, n - 1); } return a(1.5, 3) + b(u32(2), 2) * 10.; }',
      'z()',
      43.5,
    ],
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
