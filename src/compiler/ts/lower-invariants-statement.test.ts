import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;

describe('a spread is one sentence naming the spread', () => {
  it('in an expression, with no arity text and no annotation error', () => {
    const halves = bothRefuse(
      program('export function f(a: array<f32, 2>): f32 { const b = [...a, 1.]; return 1.; }'),
      'TS8013',
      '"...a" spreads a list into a list, which a shader array does not do: write its elements, a[0], a[1].',
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.editor).toHaveLength(1);
  });
  it('in a declaration initializer, with no arity text and no annotation error', () => {
    const halves = bothRefuse(
      program(
        'export function f(a: array<f32, 2>): f32 { const b: array<f32, 3> = [...a, 1.]; return 1.; }',
      ),
      'TS8013',
      '"...a" spreads a list into a list, which a shader array does not do: write its elements, a[0], a[1].',
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.editor).toHaveLength(1);
  });
});

describe('a name the file declares shadows a constant of the extension table', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['enum E', 'enum E { A, B }\nexport function f(): f32 { return f32(E.B); }'],
    [
      'namespace PI',
      'namespace PI { export const x = 3.; }\nexport function f(): f32 { return PI.x; }',
    ],
    [
      'class TAU',
      'class TAU { x: f32 = 6.; }\nexport function f(): f32 { const t = new TAU(); return t.x; }',
    ],
    ['function PI', 'function PI(): f32 { return 3.; }\nexport function f(): f32 { return PI(); }'],
  ];
  for (const [name, source] of cases) {
    it(name, () => {
      const halves = bothTake(program(source));
      expect(halves.compiler).toEqual([]);
      expect(halves.editor).toEqual([]);
    });
  }
});

describe('a for start that does not fit its counter', () => {
  it('an i32 start out of range gives exactly one diagnostic', () => {
    const halves = bothRefuse(
      program(
        'export function f(): f32 { for (let i: i32 = 3000000000; i < 4; i++) {} return 1.; }',
      ),
      'TS8003',
      'The value has to fit: 3000000000 is outside i32, which holds -2147483648 to 2147483647 (§13).',
    );
    expect(halves.result.diagnostics).toHaveLength(1);
  });
  it('a u32 start of 0.5 gives the declared-type mismatch', () => {
    bothRefuse(
      program('export function f(): f32 { for (let i: u32 = 0.5; i < 2; i++) {} return 1.; }'),
      'TS8003',
      'Type mismatch: cannot for-init i u32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});
