// Verifies: Rule 8.19 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';

const G = 'function g(c: boolean) { return select(0, 1, c); }';
const entry = (ret: string, body: string): string =>
  `export function f(c: boolean, n: i32, y: f32): ${ret} {\n${body}\n}`;
const program = (...parts: string[]): string => `"use typeshade";\n${parts.join('\n')}\n`;

type Taken = ReturnType<typeof bothTake>;

const bothOracles = (halves: Taken, c: boolean, want: number): void => {
  expect(halves.result.eval('f', [c, 7, 0.5])).toBe(want);
  for (const make of [compileModule, compileModuleJs]) {
    expect(make(halves.result.module!).fns.f!(c, 7, 0.5), make.name).toBe(want);
  }
};

describe('Rule 8.19: a function that writes no result type and returns a select or a conditional', () => {
  it.each([
    ['a select', G],
    ['a conditional', 'function g(c: boolean) { return c ? 1 : 0; }'],
    ['a let that holds a select', 'function g(c: boolean) { let a = select(0, 1, c); return a; }'],
    ['an arrow function whose body is a select', 'const g = (c: boolean) => select(0, 1, c);'],
  ])('returns an i32 where a call asks an i32: %s', (_name, definition) => {
    const halves = bothTake(
      program(definition, entry('i32', 'const i: i32 = g(c);\nreturn i + n;')),
    );
    expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> i32 \{/);
    expect(halves.result.glsl!.library).toMatch(/int g\(bool c\)/);
    bothOracles(halves, true, 8);
    bothOracles(halves, false, 7);
  });

  it.each([
    ['arithmetic over a select', 'function g(c: boolean) { return select(0, 1, c) + 1; }', 9, 8],
    ['a group in an arm', 'function g(c: boolean) { return select(1 + 2, 3, c); }', 10, 10],
    ['an arrow function with arithmetic', 'const g = (c: boolean) => select(0, 1, c) + 1;', 9, 8],
  ])('returns an i32 for %s where a call asks an i32', (_name, definition, whenTrue, whenFalse) => {
    const halves = bothTake(
      program(definition, entry('i32', 'const i: i32 = g(c);\nreturn i + n;')),
    );
    expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> i32 \{/);
    bothOracles(halves, true, whenTrue);
    bothOracles(halves, false, whenFalse);
  });

  it('returns a u32 where a call asks a u32', () => {
    const halves = bothTake(program(G, entry('i32', 'const k: u32 = g(c);\nreturn n + i32(k);')));
    expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> u32 \{/);
    bothOracles(halves, true, 8);
  });

  it('decides the same as a function that returns a literal', () => {
    const literal = bothTake(
      program(
        'function g(c: boolean) { return 0; }',
        entry('i32', 'const i: i32 = g(c);\nreturn i + n;'),
      ),
    );
    expect(literal.result.wgsl).toMatch(/fn g\(c: bool\) -> i32 \{/);
  });

  it('returns an f32 where no call asks an integer', () => {
    const halves = bothTake(program(G, entry('f32', 'return y * g(c) + g(c) / 2;')));
    expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> f32 \{/);
    bothOracles(halves, true, 1);
    bothOracles(halves, false, 0);
  });

  it('takes a copy for each type that the calls ask, as a literal function does', () => {
    const halves = bothTake(
      program(
        G,
        entry('f32', 'const i: i32 = g(c);\nconst j: f32 = g(c);\nreturn f32(i) + j + y;'),
      ),
    );
    expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> f32 \{/);
    expect(halves.result.wgsl).toMatch(/fn g_i32\(c: bool\) -> i32 \{/);
    bothOracles(halves, true, 2.5);
    bothOracles(halves, false, 0.5);
  });

  it('keeps the f32 that the host reads for an exported function', () => {
    const halves = bothTake(
      program('export ' + G, entry('i32', 'const i: i32 = g(c);\nreturn i + n;')),
    );
    expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> f32 \{/);
    expect(halves.result.wgsl).toMatch(/fn g_i32\(c: bool\) -> i32 \{/);
    bothOracles(halves, true, 8);
  });

  it('does not depend on the order of the functions', () => {
    const before = bothTake(program(G, entry('i32', 'const i: i32 = g(c);\nreturn i + n;')));
    const after = bothTake(program(entry('i32', 'const i: i32 = g(c);\nreturn i + n;'), G));
    for (const halves of [before, after]) {
      expect(halves.result.wgsl).toMatch(/fn g\(c: bool\) -> i32 \{/);
      bothOracles(halves, true, 8);
    }
  });

  it('refuses a / over a call that some call makes an integer, as for a literal', () => {
    const divided = (definition: string): readonly string[] => {
      const halves = bothHalves(
        program(definition, entry('i32', 'const i: i32 = g(c) / 2;\nreturn i + n;')),
      );
      expect(halves.editor).toEqual(halves.compiler);
      return halves.compiler;
    };
    const literal = divided('function g(c: boolean) { return 4; }');
    expect(literal).toHaveLength(1);
    expect(divided('function g(c: boolean) { return select(2, 4, c); }')).toEqual(literal);
  });
});
