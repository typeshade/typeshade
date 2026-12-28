import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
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
    ['(-1294967296|0) / 3 < -431655765', QUOTIENT < -431655765],
    ['-431655765 > (-1294967296|0) / 3', -431655765 > QUOTIENT],
    ['(-1294967296|0) / 3 >= -431655765', QUOTIENT >= -431655765],
    ['(-1294967296|0) / 3 == -431655776', QUOTIENT === -431655776],
    ['(-1294967296|0) / 3 != -431655776', QUOTIENT !== -431655776],
    ['(5|0) / 2 > 2', 5 / 2 > 2],
  ])('reads the exact quotient of a tree, as TypeScript does: %s', (condition, value) => {
    expect(valuesAt(`return ${condition} ? 1 : 0;`)).toEqual(at(value ? 1 : 0));
  });

  it('refuses a tree with two readings under the "/", as change 0202 says', () => {
    for (const body of [
      'return (3000000000|0) / 3 < -431655765 ? 1 : 0;',
      'while ((3000000000|0) / 3 < -431655765) {\n    return 2;\n  }\n  return 1;',
    ]) {
      bothRefuse(
        program(body),
        'TS8003',
        '"3000000000|0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "/" ' +
          'does not say which value it means.',
      );
    }
  });

  it.each([
    ['f32(16777216) + 1', 16777216],
    ['f32(1) + 16777217', 16777216],
  ])('rounds an f32 sum of constants as the target rounds it: %s (Rule 1.3)', (sum, value) => {
    const body = `return i32(${sum});`;
    expect(valuesAt(body)).toEqual(at(value));
    const { wgsl, glsl } = bothTake(program(body)).result;
    expect(wgsl).toContain(`return ${value};`);
    expect(glsl!.library).toContain(`return ${value};`);
  });

  it('gives a run-time f32 the same sum', () => {
    const { module } = bothTake(
      '"use typeshade";\nexport function sum(x: f32): i32 { return i32(x + 1.); }',
    ).result;
    for (const level of ['O0', 'O1', 'O2'] as const) {
      const cpu = compileModule(optimizeAt(module, level), { precision: 'f32' });
      expect(cpu.fns['sum']!(16777216)).toBe(16777216);
    }
  });

  it('orders two constants by their f32 values, in the emitted text too', () => {
    const source = program('return f32(16777217) > f32(16777216) ? 1 : 0;');
    expect(Math.fround(16777217) > 16777216).toBe(false);
    expect(valuesAt('return f32(16777217) > f32(16777216) ? 1 : 0;')).toEqual(at(0));
    expect(valuesAt('return f32(16777217) <= f32(16777216) ? 1 : 0;')).toEqual(at(1));
    expect(bothTake(source).result.wgsl).toContain('return 0;');
  });

  it.each([
    ['f32(-431655765)', '<', QUOTIENT < Math.fround(-431655765)],
    ['Math.fround(-431655765)', '<', QUOTIENT < Math.fround(-431655765)],
    ['f32(-431655765)', '>', QUOTIENT > Math.fround(-431655765)],
  ])('reads the f32 value of a constant %s beside the quotient (%s)', (peer, op, value) => {
    expect(valuesAt(`return (-1294967296|0) / 3 ${op} ${peer} ? 1 : 0;`)).toEqual(
      at(value ? 1 : 0),
    );
  });

  it.each([
    ['16777217. > 16777216.', 16777217 > 16777216],
    ['0.1 + 0.2 > 0.3', 0.1 + 0.2 > 0.3],
    ['-1.00000001 < -1.', -1.00000001 < -1],
    ['0.1 + 0.2 <= 0.3', 0.1 + 0.2 <= 0.3],
  ])('orders two written numbers exactly in both precisions: %s', (condition, value) => {
    const body = `return ${condition} ? 1 : 0;`;
    const { result } = bothTake(program(body));
    expect(valuesAt(body)).toEqual(at(value ? 1 : 0));
    expect(result.eval('t', [1, 1, 1])).toBe(value ? 1 : 0);
    expect(result.wgsl).toContain(`return ${value ? '1' : '0'};`);
  });

  it.each([
    'const k = 16777217.;\n  return k > 16777216. ? 1 : 0;',
    'return (16777217. as number) > 16777216. ? 1 : 0;',
    'return Math.max(16777217., 1.) > 16777216. ? 1 : 0;',
    'return Math.PI > 3.14159265 ? 1 : 0;',
  ])('orders a named, a wrapped and a Math constant exactly: %s', (body) => {
    const { result } = bothTake(program(body));
    expect(valuesAt(body)).toEqual(at(1));
    expect(result.wgsl).toContain('return 1;');
  });

  it.each([
    ['(-1294967296|0) / 3 == -431655776', 1],
    ['(-1294967296|0) / 3 != -431655776', 2],
    ['(-1294967296|0) / 3 < -431655765', 2],
    ['(16777217|0) / 2 > 8388608', 2],
  ] as const)('reads the exact quotient in the condition of a loop: %s', (condition, value) => {
    for (const head of [`while (${condition})`, `for (; ${condition}; )`]) {
      const body = `${head} {\n    return 2;\n  }\n  return 1;`;
      bothTake(program(body));
      expect(valuesAt(body)).toEqual(at(value));
    }
  });

  it.each(['1. < 2.', '(5|0) / 2 > 2', '(1. < 2.) as boolean', '(1. < 2.)!'])(
    'keeps the refusal of a function that only a loop over %s leaves, in both halves',
    (condition) => {
      const { compiler, editor } = bothHalves(
        program(`while (${condition}) {\n    return 1;\n  }`),
      );
      expect(compiler).toHaveLength(1);
      expect(compiler[0]).toContain('typeshade TS8021: ');
      expect(editor).not.toEqual([]);
    },
  );

  it('takes the comparison as the initializer of a module constant', () => {
    const { result } = bothTake(
      '"use typeshade";\nconst B = (5|0) / 2 > 2;\nexport function t(): i32 {\n  return B ? 1 : 0;\n}\n',
    );
    expect(result.eval('t', [])).toBe(1);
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

  it('takes a difference of named constants whose f32 value fits', () => {
    expect(valuesAt('const k = f32(2147483700);\n  return i32(k - f32(100));')).toEqual(
      at(Math.fround(Math.fround(2147483700) - 100)),
    );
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
