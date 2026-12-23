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
  ['a callback of an array method', 'const a = [0.5]; a.forEach((x) => { i += 1; s += x; });', 1.5],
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

  it('to the loop counter, in the GLSL of a fragment entry', () => {
    const { result } = bothTake(`"use typeshade";
@fragment
export function fs(): vec4f { let s = 0.; for (let i = 0; i < 5; i++) { ${COUNTER_WRITERS[0]![1]} } return vec4(s); }`);
    expect(result.glsl!.fragment).toMatch(/\bfor \(/);
    expect(result.glsl!.fragment).not.toMatch(/fs_b\(\d/);
  });

  it.each([
    ['an assignment of its result', 'x = b();', 22],
    ['a compound assignment of its result', 'x += b();', 53],
  ])('to a variable that the unrolled loop also writes, by %s', (_by, write, expected) => {
    const source = inFunction(
      `let x = 1.; const b = (): f32 => { x += 1.; return x * 2.; }; for (let i = 0; i < 3; i++) { ${write} } s = x;`,
    );
    expect(valuesOf(source)).toEqual([expected, expected, expected]);
    expect(bothTake(source).result.wgsl).toMatch(/_b\(&x\)/);
    expect(bothTake(source).result.wgsl).not.toMatch(/_b\(&(\d|x_)/);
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
