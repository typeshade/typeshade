import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const program = (body: string, result = 'i32'): string =>
  `"use typeshade";\nexport function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${body}\n}\n`;

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const valuesAt = (source: string, args: readonly unknown[] = [-9, 7, 1.5]): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

const at = (value: number): number[] => LEVELS.map(() => value);

const C = 'let c = (3000000000|0);\n  let d = c;\n  ';
const A = 'let a = 1 << 30;\n  let b = a + a;\n  ';
const TS_D = 3000000000 | 0;
const TS_B = 2 ** 30 + 2 ** 30;

const numbers = (name: string, edit?: string): string =>
  `"${name}" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "/" does ` +
  `not say which value it means.${edit === undefined ? '' : ` Write "${edit}" for the i32 value.`}`;

const unproven = (name: string, edit?: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${name}" agree, so ` +
  `the "/" does not say which value it means.${edit === undefined ? '' : ` Write "${edit}" for the i32 value.`}`;

describe('a refused tree quotient names no edit that truncates where TypeScript does not (#1446)', () => {
  it('names no i32 edit where a comparison reads the quotient of a held u32 tree', () => {
    expect(TS_D / 3 < -431655765).toBe(true);
    bothRefuse(program(`${C}return d / 3 < -431655765 ? 1 : 0;`), 'TS8003', numbers('d'));
    bothRefuse(program(`${C}return d / 3 < -431655765 ? 1 : 0;`, 'u32'), 'TS8003', numbers('d'));
    expect(valuesAt(program(`${C}return i32(d) / 3 < -431655765 ? 1 : 0;`))).toEqual(at(0));
  });

  it('names no i32 edit where a comparison reads a quotient whose divisor is the tree', () => {
    expect(7 / TS_D < 0).toBe(true);
    bothRefuse(program(`${C}return 7 / d < 0 ? 1 : 0;`), 'TS8003', numbers('d'));
    bothRefuse(program(`${C}return 7 / d === 0 ? 1 : 0;`), 'TS8003', numbers('d'));
    expect(valuesAt(program(`${C}return 7 / i32(d) < 0 ? 1 : 0;`))).toEqual(at(0));
  });

  it('names no i32 edit beside a typed i32 divisor that a comparison reads (#1427)', () => {
    expect((TS_B | 0) / -9 > 238609294).toBe(true);
    bothRefuse(program(`${A}return b / ii > 238609294 ? 1 : 0;`), 'TS8003', unproven('b'));
    expect(valuesAt(program(`${A}return i32(b) / ii > 238609294 ? 1 : 0;`))).toEqual(at(0));
  });

  it('names no i32 edit for a tree the compiler cannot prove, where a comparison reads it', () => {
    bothRefuse(program(`${A}return b / 7 > 5 ? 1 : 0;`), 'TS8003', unproven('b'));
    bothRefuse(program(`${A}return b / 3 > 5 ? 1 : 0;`), 'TS8003', unproven('b'));
  });

  it('names no float edit either: f32 rounds the quotient onto the constant', () => {
    expect(valuesAt(program(`${C}return f32(i32(d)) / 3 < -431655765 ? 1 : 0;`))).toEqual(at(0));
  });

  it("still names the edit where the edited quotient is exact, and the edit gives TypeScript's value", () => {
    expect(Number.isInteger(TS_D / 7)).toBe(true);
    bothRefuse(program(`${C}return d / 7 > 5 ? 1 : 0;`), 'TS8003', numbers('d', 'i32(d)'));
    expect(valuesAt(program(`${C}return i32(d) / 7 > 5 ? 1 : 0;`))).toEqual(
      at(TS_D / 7 > 5 ? 1 : 0),
    );
    bothRefuse(program(`${C}return d / 2 < 0 ? 1 : 0;`), 'TS8003', numbers('d', 'i32(d)'));
    expect(valuesAt(program(`${C}return i32(d) / 2 < 0 ? 1 : 0;`))).toEqual(
      at(TS_D / 2 < 0 ? 1 : 0),
    );
  });

  it('still names the edit where a bit operator truncates the quotient as TypeScript does', () => {
    const value = ((TS_B | 0) / -9) | 0;
    expect(value).toBe(238609294);
    bothRefuse(program(`${A}return (b / ii) | 0;`), 'TS8003', unproven('b', 'i32(b)'));
    expect(valuesAt(program(`${A}return i32(b) / ii | 0;`))).toEqual(at(value));
  });

  it("keeps Rule 1.3 for typed i32 operands: the quotient truncates where TypeScript's does not", () => {
    expect(-1294967296 / 3 < -431655765 ? 1 : 0).toBe(1);
    expect(valuesAt(program('return ii / 3 < -431655765 ? 1 : 0;'), [-1294967296, 7, 1.5])).toEqual(
      at(0),
    );
  });
});
