import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const program = (body: string, result = 'i32'): string =>
  `"use typeshade";\nexport function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${body}\n}\n`;

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const valuesAt = (body: string, args: readonly unknown[] = [1, 1, 1]): unknown[] => {
  const { result } = bothTake(program(body));
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

const at = (value: number): number[] => LEVELS.map(() => value);

describe('a comparison of written numbers has one value at every level (#2599)', () => {
  const QUOTIENT = (3000000000 | 0) / 3;

  it.each([
    ['(3000000000|0) / 3 < -431655765', QUOTIENT < -431655765],
    ['-431655765 > (3000000000|0) / 3', -431655765 > QUOTIENT],
    ['(3000000000|0) / 3 >= -431655765', QUOTIENT >= -431655765],
    ['(3000000000|0) / 3 == -431655776', QUOTIENT === -431655776],
    ['(3000000000|0) / 3 != -431655776', QUOTIENT !== -431655776],
    ['(5|0) / 2 > 2', 5 / 2 > 2],
  ])('reads the exact quotient of a tree, as TypeScript does: %s', (condition, value) => {
    expect(valuesAt(`return ${condition} ? 1 : 0;`)).toEqual(at(value ? 1 : 0));
  });

  it('does not fold an order that the rounding to f32 changes', () => {
    expect(Math.fround(16777217) > 16777216).toBe(false);
    expect(valuesAt('return f32(16777217) > f32(16777216) ? 1 : 0;')).toEqual(at(0));
    expect(valuesAt('return f32(16777217) <= f32(16777216) ? 1 : 0;')).toEqual(at(1));
  });

  it('keeps the comparison beside a run-time f32', () => {
    expect(valuesAt('return (5|0) / 2 > f ? 1 : 0;', [1, 1, 2.25])).toEqual(at(1));
    expect(valuesAt('return (5|0) / 2 > f ? 1 : 0;', [1, 1, 2.5])).toEqual(at(0));
  });
});

describe('i32() and u32() of a constant f32() read the f32 value (#2600)', () => {
  it.each([
    ['f32(16777217)', Math.fround(16777217)],
    ['Math.fround(16777217)', Math.fround(16777217)],
    ['-f32(16777217)', -Math.fround(16777217)],
    ['f32(-431655765) * 2.', Math.fround(-431655765) * 2],
    ['f32(2147483500)', 2147483520],
    ['f32(7) / 2.', 3],
    ['f32(0.7) * 10.', Math.fround(Math.fround(0.7) * 10)],
  ])('%s', (converted, value) => {
    expect(valuesAt(`return i32(${converted});`)).toEqual(at(value));
  });

  it('gives the value that the same conversion gives at run time', () => {
    const constant = valuesAt('return i32(f32(-431655765) * 2.);');
    expect(valuesAt('return i32(f32(ii) * 2.);', [-431655765, 1, 1])).toEqual(constant);
  });

  it('keeps the exact value of a written float with no f32()', () => {
    expect(valuesAt('return i32(16777217. * 1.);')).toEqual(at(16777217));
  });

  it('refuses a constant that the f32 rounds out of the integer type', () => {
    const targets =
      'and the two targets compute different values for a float that does not. Measured: ' +
      'u32(-1.) is 0 on WGSL and 4294967295 on GLSL ES 3.00, and u32(4.3e9) is 4294967295 ' +
      'there and 5032960 here. Clamp it first if you want one answer, e.g.';
    bothRefuse(
      program('return i32(f32(2147483647));'),
      'TS8003',
      `i32(2147483648) is out of range: an i32 holds -2147483648 to 2147483647, ${targets} ` +
        'i32(clamp(x, -2147483648., 2147483647.)).',
    );
    bothRefuse(
      program('return u32(f32(4294967295));', 'u32'),
      'TS8003',
      `u32(4294967296) is out of range: a u32 holds 0 to 4294967295, ${targets} ` +
        'u32(clamp(x, 0., 4294967295.)).',
    );
  });
});
