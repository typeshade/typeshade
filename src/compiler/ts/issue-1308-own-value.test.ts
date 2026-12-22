import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const program = (body: string): string =>
  `"use typeshade";\nexport function t(ii: i32, vi: u32, f: f32): f32 {\n  ${body}\n}\n`;

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const ARGS: readonly (readonly unknown[])[] = [
  [-3, 7, 1.5],
  [3, 2, 1.5],
  [3, 9, 1.5],
];

const valuesAt = (source: string): unknown[][] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return ARGS.map((args) => (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args));
  });
};

const at = (...values: number[]): number[][] => LEVELS.map(() => values);

const I2 = 'let a = (0xF0000000|0);\n  let c = a;\n  ';
const U2 = 'let a = 0xF0000000;\n  let c = a;\n  ';
const sum = (header: string, body: string, result = 'return f32(a - c);'): string =>
  program(`${header}${body}\n  ${result}`);

const refusal = (expression: string, type: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${expression}" agree, ` +
  `so the "f32()" does not say which value it means. Write "${type}(${expression})" for the ${type} value.`;

describe('a store that reads its own variable keeps only the pairs that occur (issue 1308, Amendment A9)', () => {
  it('takes an i32 store of the variable alone, and the value is the one TypeScript gives', () => {
    expect(valuesAt(sum(I2, 'a += 1;'))).toEqual(at(1, 1, 1));
    expect(valuesAt(sum(I2, 'a++;'))).toEqual(at(1, 1, 1));
    expect(valuesAt(sum(I2, 'a = a + 1;'))).toEqual(at(1, 1, 1));
    expect(valuesAt(sum(I2, 'a += 1;\n  a += 1;'))).toEqual(at(2, 2, 2));
  });

  it('takes an i32 store that reads the other variable, or both variables', () => {
    expect(valuesAt(sum(I2, 'a = c + 1;'))).toEqual(at(1, 1, 1));
    expect(valuesAt(sum(I2, 'a = a - c;'))).toEqual(at(268435456, 268435456, 268435456));
    expect(valuesAt(sum(I2, 'a += 1;\n  c += 1;'))).toEqual(at(0, 0, 0));
  });

  it('takes the same store under the other readings of the pair', () => {
    expect(valuesAt(sum(I2, 'a += 1;', 'let r = a - c;\n  return f32(r);'))).toEqual(at(1, 1, 1));
    expect(valuesAt(sum(I2, 'a -= 1;', 'return f32(c - a);'))).toEqual(at(1, 1, 1));
  });

  it('takes a literal store of either variable under the other reads of the pair', () => {
    expect(valuesAt(sum(I2, 'a = 0xF0000001;', 'return f32(a + c);'))).toEqual(
      at(3758096384, 3758096384, 3758096384),
    );
    expect(valuesAt(sum(I2, 'c = 0xF0000001;', 'return f32(a + c);'))).toEqual(
      at(3758096384, 3758096384, 3758096384),
    );
    expect(valuesAt(sum(I2, 'a = 5;\n  c = 5;', 'return f32(a ^ c);'))).toEqual(at(0, 0, 0));
    expect(valuesAt(sum(I2, 'a = 5;\n  c = 5;', 'return f32(a + c);'))).toEqual(at(10, 10, 10));
  });

  it('keeps refusing a store of the other variable, or a literal that the pair cannot prove', () => {
    bothRefuse(sum(I2, 'c += 1;'), 'TS8003', refusal('a - c', 'i32'));
    bothRefuse(sum(I2, 'a = 0xF0000001;'), 'TS8003', refusal('a - c', 'i32'));
    bothRefuse(sum(I2, 'a += 1;', 'return f32(a + c);'), 'TS8003', refusal('a + c', 'i32'));
  });
});

describe('a u32 literal that nothing types is an f32, so its sum rounds (cost of OD-7)', () => {
  it('takes the stores past 0xF0000000 and gives the f32 value, which TypeScript does not', () => {
    for (const store of ['a += 1;', 'a++;', 'a = a + 1;', 'a = c + 1;', 'a = 0xF0000001;']) {
      expect(valuesAt(sum(U2, store))).toEqual(at(0, 0, 0));
    }
    expect(valuesAt(sum(U2, 'a += 1;\n  a += 1;'))).toEqual(at(0, 0, 0));
  });

  it('gives the value TypeScript gives where both variables take the same store', () => {
    expect(valuesAt(sum(U2, 'a += 1;\n  c += 1;'))).toEqual(at(0, 0, 0));
    expect(valuesAt(sum(U2, 'a = 5;\n  c = 5;'))).toEqual(at(0, 0, 0));
  });
});
