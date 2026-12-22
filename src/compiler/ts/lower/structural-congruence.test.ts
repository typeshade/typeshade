// Verifies: Rule 5.1
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const LOOP = 'let g = 1 << 30; for (let k = 0; k < ii; k++) { g = g + 1; } ';

const program = (decls: string, result: string, body: string): string =>
  `"use typeshade";\n${decls}\nexport function t(ii: i32, vi: u32): ${result} {\n  ${body}\n}\n`;

const valuesAt = (source: string): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(0, 7);
  });
};

const at = (value: number): number[] => LEVELS.map(() => value);

const G = 1 << 30;

const unproven = (name: string, operator: string, edit = ''): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${name}" agree, ` +
  `so the "${operator}" does not say which value it means.${edit}`;

const i32Edit = ' Write "i32(g)" for the i32 value.';

describe('a conversion takes an operand that is congruent by structure (change 0202)', () => {
  it.each([
    ['an arithmetic shift', 'u32', 'u32(g >> 1)', unproven('g', '>>', i32Edit), G >> 1],
    ['a quotient', 'u32', 'u32(g / 3)', unproven('g', '/', i32Edit), Math.trunc(G / 3)],
    ['a max', 'u32', 'u32(max(g, 1))', unproven('g', 'max', i32Edit), Math.max(G, 1)],
  ])('refuses %s and takes its edit', (_name, type, value, sentence, expected) => {
    const source = (v: string) => program('', type, `${LOOP}return ${v};`);
    bothRefuse(source(value), 'TS8003', sentence);
    expect(valuesAt(source(value.replace('(g', '(i32(g)')))).toEqual(at(expected >>> 0));
  });

  it('refuses a builtin that reads the sign, with no edit', () => {
    bothRefuse(
      program('', 'i32', `${LOOP}return i32(firstLeadingBit(g));`),
      'TS8003',
      unproven('firstLeadingBit(g)', 'i32()'),
    );
  });

  it.each([
    ['a sum', 'g + 1', G + 1],
    ['a shift to the left', 'g << 3', G << 3],
    ['the bit operators', '~g ^ (g | 0)', (~G ^ (G | 0)) >>> 0],
    ['a select', 'select(g, 1, ii > 0)', G],
    ['a function of the bit pattern', 'reverseBits(g)', 2],
    ['a product below 2^53', 'g * 1048576 + 1', (G * 1048576 + 1) >>> 0],
  ])('takes %s with the TypeScript value', (_name, value, expected) => {
    expect(valuesAt(program('', 'u32', `${LOOP}return u32(${value});`))).toEqual(
      at(expected >>> 0),
    );
  });

  it('refuses a product past 2^53, where the wrapped product differs', () => {
    expect((G * 8388608 + 1) >>> 0).not.toBe((Math.imul(G, 8388608) + 1) >>> 0);
    bothRefuse(
      program('', 'u32', `${LOOP}return u32(g * 8388608 + 1);`),
      'TS8003',
      unproven('g * 8388608 + 1', 'u32()'),
    );
  });

  it('takes a written product past 2^53 whose TypeScript value the bit operator keeps', () => {
    expect((2147483647 * 2147483647) | 0).not.toBe(Math.imul(2147483647, 2147483647));
    expect(valuesAt(program('', 'i32', 'return i32((2147483647 * 2147483647) | 0);'))).toEqual(
      at((2147483647 * 2147483647) | 0),
    );
  });

  it('refuses a callee body once, and its edit compiles', () => {
    const source = program('function q(v) { return v >> 1; }', 'u32', `${LOOP}return u32(q(g));`);
    bothRefuse(source, 'TS8003', unproven('v', '>>', ' Write "i32(v)" for the i32 value.'));
    expect(valuesAt(source.replace('v >> 1', 'i32(v) >> 1'))).toEqual(at(G >> 1));
  });
});
