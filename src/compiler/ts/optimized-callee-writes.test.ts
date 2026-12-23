import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/index.js';
import { bothTake } from '../../testing/both-halves.js';

const inFunction = (body: string): string =>
  `"use typeshade";\nexport function t(n: i32): f32 { let s = 0.; ${body} return s; }`;

const COUNTER_WRITERS: readonly (readonly [string, string, number])[] = [
  ['an arrow function', 'const b = (): f32 => { i += 1; return 0.5; }; s += b();', 1.5],
  ['a nested function', 'function b(): f32 { i += 1; return 0.5; } s += b();', 1.5],
  ['an immediate call', 's += ((): f32 => { i += 1; return 0.5; })();', 1.5],
  [
    'a function that an arrow function calls',
    'const b = (): void => { const c = (): void => { i += 1; }; c(); }; b(); s += 0.5;',
    1.5,
  ],
  [
    'an arrow function called after an element store',
    'const a = [0., 0., 0., 0., 0.]; const b = (): void => { i += 1; }; a[i] = 3.; b(); s += a[i - 1];',
    9,
  ],
];

const VECTOR_WRITERS: readonly (readonly [string, string, number])[] = [
  [
    'an arrow function',
    inFunction(
      'let x = 1.; const b = (): f32 => { x += 1.; return 0.5; }; const v = vec2(x, 2.); s += b(); s += v.x;',
    ),
    1.5,
  ],
  [
    'a method',
    `"use typeshade";
class Counter { x: f32 = 1.; next(): f32 { this.x += 1.; return 0.5; } }
export function t(n: i32): f32 { const c = new Counter(); const v = vec2(c.x, 2.); const y = c.next(); return v.x + y; }`,
    1.5,
  ],
];

const valuesOf = (source: string): readonly unknown[] => {
  const { result } = bothTake(source);
  const module = result.module!;
  return [module, optimizeAt(module, 'O1'), optimizeAt(module, 'O2')].map((m) =>
    compileModule(m).fns.t!(5),
  );
};

describe('the optimizer keeps a write that a called function makes', () => {
  it.each(COUNTER_WRITERS)('to the loop counter, by %s', (_by, body, expected) => {
    const source = inFunction(`for (let i = 0; i < 5; i++) { ${body} }`);
    expect(valuesOf(source)).toEqual([expected, expected, expected]);
    expect(bothTake(source).result.wgsl).not.toMatch(/&\d/);
  });

  it('and still unrolls a loop whose called function only reads the counter', () => {
    const source = inFunction(
      'for (let i = 0; i < 5; i++) { const g = (): f32 => f32(i); s += g(); }',
    );
    expect(valuesOf(source)).toEqual([10, 10, 10]);
    expect(bothTake(source).result.wgsl).not.toMatch(/\b(for|loop)\b/);
  });

  it.each(VECTOR_WRITERS)(
    'to a name that a vector was built from, by %s',
    (_by, source, expected) => {
      expect(valuesOf(source)).toEqual([expected, expected, expected]);
    },
  );
});
