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

  it('names the edit where a bit operator truncates a quotient by a constant as TypeScript does', () => {
    const value = ((TS_B | 0) / 7) | 0;
    expect(value).toBe(-306783378);
    bothRefuse(program(`${A}return (b / 7) | 0;`), 'TS8003', unproven('b', 'i32(b)'));
    expect(valuesAt(program(`${A}return i32(b) / 7 | 0;`))).toEqual(at(value));
  });

  it('names the edit where a bit operator or an i32 result converts a quotient by a typed i32', () => {
    const value = ((TS_B | 0) / -9) | 0;
    expect(value).toBe(238609294);
    bothRefuse(program(`${A}return (b / ii) | 0;`), 'TS8003', unproven('b', 'i32(b)'));
    expect(valuesAt(program(`${A}return i32(b) / ii | 0;`))).toEqual(at(value));
    bothRefuse(program(`${A}return b / ii;`), 'TS8003', unproven('b', 'i32(b)'));
    expect(valuesAt(program(`${A}return i32(b) / ii;`))).toEqual(at(value));
  });

  it("keeps Rule 1.3 for typed i32 operands: the quotient truncates where TypeScript's does not", () => {
    expect(-1294967296 / 3 < -431655765 ? 1 : 0).toBe(1);
    expect(valuesAt(program('return ii / 3 < -431655765 ? 1 : 0;'), [-1294967296, 7, 1.5])).toEqual(
      at(0),
    );
  });

  it('names a u32 edit only where the u32 quotient is exact', () => {
    const value = (TS_D >>> 0) / 2;
    expect(Number.isInteger(value)).toBe(true);
    bothRefuse(
      program(`${C}let y: u32 = d / 2;\n  return i32(y);`),
      'TS8003',
      `${numbers('d')} Write "u32(d)" for the u32 value.`,
    );
    expect(valuesAt(program(`${C}let y: u32 = u32(d) / 2;\n  return i32(y);`))).toEqual(
      at(value | 0),
    );
  });

  it('names no declared u32 edit: TypeScript keeps the value the declaration does not change', () => {
    const sentence = (op: string, name = 'd'): string =>
      `"${name}" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "${op}" ` +
      'does not say which value it means.';
    expect(TS_D / 3 > 5).toBe(false);
    expect((TS_D >>> 0) / 3 > 5).toBe(true);
    bothRefuse(
      program('const c = (3000000000|0);\n  return c / 3 > 5 ? 1 : 0;'),
      'TS8003',
      sentence('/', 'c'),
    );
    bothRefuse(program(`${C}d /= 3;\n  return 0;`), 'TS8003', sentence('/='));
    bothRefuse(program(`${C}d /= 7;\n  return 0;`), 'TS8003', sentence('/='));
  });

  it('names the u32 edit where u32 annotations convert the quotient, as TypeScript does', () => {
    const value = Math.trunc((TS_D >>> 0) / 7) >>> 0;
    bothRefuse(program(`${C}let y: u32 = d / 7;\n  let z: u32 = d / 7;\n  return 0;`), 'TS8003', [
      `${numbers('d')} Write "u32(d)" for the u32 value.`,
      `${numbers('d')} Write "u32(d)" for the u32 value.`,
    ]);
    expect(valuesAt(program(`${C}let y: u32 = u32(d) / 7;\n  return i32(y);`))).toEqual(
      at(value | 0),
    );
  });

  it('names no edit, and no generic wrap, where two comparisons of the module read quotients', () => {
    bothRefuse(
      program(`${C}let p = d / 3 < -431655765;\n  let q = 7 / d < 0;\n  return p && q ? 1 : 0;`),
      'TS8003',
      [numbers('d'), numbers('d')],
    );
  });

  it('gives the generic sentence to another refusal of a module whose quotient names none', () => {
    const remainder = (edit: string): string =>
      `"d" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "%" does not ` +
      `say which value it means.${edit}`;
    bothRefuse(program(`${C}let x = 7 / d < 0 ? 1 : 0;\n  return x + d % 7;`), 'TS8003', [
      numbers('d'),
      remainder(' Write u32(…) or i32(…) around "d" to choose its value.'),
    ]);
    expect(TS_D % 7 === 0).toBe(true);
    expect(valuesAt(program(`${C}return i32(d) % 7;`))).toEqual(at(0));
  });

  it.each([
    'return acc / 7;',
    'return (acc / 7) | 0;',
    'return acc / 7 > 5 ? 1 : 0;',
    'return i32(acc / 7);',
    'let j: i32 = acc / 7;\n  return j;',
  ])('names no edit for a quotient of a product that #2496 marks incongruent: %s', (read) => {
    const L = 'let acc = (1|0);\n  for (let k = 0; k < 40; k++) {\n    acc = acc * 3;\n  }\n  ';
    expect(3 ** 40 > 2 ** 53).toBe(true);
    bothRefuse(program(`${L}${read}`), 'TS8003', unproven('acc'));
  });
});
