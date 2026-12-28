// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/index.js';
import { bothTake, type BothHalves } from '../../testing/both-halves.js';

const LEVELS = ['O0', 'O1', 'O2'] as const;

const take = (expr: string, type: 'i32' | 'u32' = 'i32', before = ''): BothHalves =>
  bothTake(
    `"use typeshade";\nexport function t(x: ${type}): ${type} { ${before} return ${expr}; }\n`,
  );

const values = (halves: BothHalves, x: number): unknown[] =>
  LEVELS.flatMap((level) =>
    [compileModule, compileModuleJs].map((make) =>
      make(optimizeAt(halves.result.module, level)).fns['t']!(x),
    ),
  );

const wgslAt = (halves: BothHalves): string[] =>
  LEVELS.map((level) => emitModuleAt(halves.result.module, level));

type Case = readonly [expr: string, value: number, settled: string];

const I32: readonly Case[] = [
  ['7 / countOneBits(0)', 7, 'return 7;'],
  ['7 % countOneBits(0)', 0, 'return 0;'],
  ['i32(-9 / countOneBits(0))', -9, 'return i32(-9);'],
  ['x / countOneBits(0)', 41, 'return x;'],
  ['x / countLeadingZeros(-1)', 41, 'return x;'],
  ['x / countTrailingZeros(1)', 41, 'return x;'],
  ['x / reverseBits(0)', 41, 'return x;'],
  ['x / (firstLeadingBit(0) + 1)', 41, 'return x;'],
  ['x / firstTrailingBit(1)', 41, 'return x;'],
  ['x / extractBits(8, 0, 3)', 41, 'return x;'],
  ['x / insertBits(8, 0, 3, 1)', 41, 'return x;'],
  ['x / abs(countOneBits(0))', 41, 'return x;'],
  ['i32(-2147483648) / firstLeadingBit(0)', -2147483648, 'return -2147483648;'],
  ['clamp(x, countOneBits(7), countOneBits(1))', 1, 'min(max(x, '],
  ['(vec2i(7, 8) / extractBits(vec2i(8, 1), 0, 1)).x', 7, 'vec2<i32>(1, -1)'],
  ['(vec2i(7, 8) / extractBits(vec2i(8, 1), 0, 1)).y', -8, 'vec2<i32>(1, -1)'],
];

const U32: readonly Case[] = [
  ['x / countOneBits(u32(0))', 41, 'return x;'],
  ['x / (firstLeadingBit(u32(0)) + 1)', 41, 'return x;'],
  ['x / extractBits(u32(8), 0, 3)', 41, 'return x;'],
];

describe('a constant zero reached through a bit builtin is settled (#1279)', () => {
  it.each([
    ...I32.map((c) => ['i32' as const, ...c] as const),
    ...U32.map((c) => ['u32' as const, ...c] as const),
  ])('%s: %s', (type, expr, value, settled) => {
    const halves = take(expr, type);
    expect(values(halves, 41)).toEqual(Array(6).fill(value));
    for (const wgsl of wgslAt(halves)) expect(wgsl).toContain(settled);
  });

  it('a shift amount of 32 is taken modulo 32', () => {
    const halves = take('x << countLeadingZeros(0)');
    expect(values(halves, 41)).toEqual(Array(6).fill(41));
    expect(wgslAt(halves)[0]).toContain('return (x << 0u);');
    for (const wgsl of wgslAt(halves)) expect(wgsl).not.toContain('countLeadingZeros');
  });

  it('a float quotient over such a zero is bound to a let', () => {
    const halves = take('i32(f32(-5) / f32(countOneBits(2) >> 2))');
    for (const wgsl of wgslAt(halves)) expect(wgsl).toMatch(/let _c\d+/);
  });
});

describe('the neighbours that the target accepts keep their spelling', () => {
  it.each([
    ['7 / countOneBits(3)', '', 3, '(7 / countOneBits(3))'],
    ['x % reverseBits(1)', '', 41, '(x % reverseBits(1))'],
    ['x << countOneBits(1)', '', 82, 'countOneBits(1)'],
    ['clamp(x, countOneBits(1), countOneBits(7))', '', 3, 'clamp(x, '],
    ['x / countOneBits(x)', '', 13, 'countOneBits(x)'],
  ])('%s', (expr, before, value, kept) => {
    const halves = take(expr, 'i32', before);
    expect(values(halves, 41)).toEqual(Array(6).fill(value));
    expect(wgslAt(halves)[0]).toContain(kept);
  });

  it('a divisor held in a let is no constant expression at O0', () => {
    const halves = take('i32(-9 / z)', 'i32', 'let z = countOneBits(0);');
    expect(wgslAt(halves)[0]).toContain('countOneBits(0)');
    expect(new Set(values(halves, 41)).size).toBe(1);
  });

  it('a function of the file under the name of a bit builtin is not evaluated', () => {
    const { result } = bothTake(
      `"use typeshade";\nfunction countOneBits(x: i32): i32 { return x + 1; }\nexport function t(x: i32): i32 { return x / countOneBits(0); }\n`,
    );
    expect(result.wgsl).toContain('countOneBits_(0)');
    expect(result.eval('t', [41])).toBe(41);
  });
});
