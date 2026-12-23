// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (body: string, result = 'i32', before = ''): string =>
  `"use typeshade";\n${before}export function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${body}\n}\n`;

const valuesAt = (source: string, args: readonly unknown[] = [9, 9, 9]): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

const at = (value: number): number[] => LEVELS.map(() => value);

const TREE = 'let d = (-7|0);\n  ';

describe('a quotient of written integers over a constant 0 is 0 in an integer position (#2601)', () => {
  it.each([
    ['return i32((-7|0) / 0);', (-7 / 0) | 0],
    [`${TREE}return (d / 0) | 0;`, (-7 / 0) | 0],
    [`${TREE}return d / 0;`, (-7 / 0) | 0],
    ['return (-7|0) / 0;', (-7 / 0) | 0],
    ['return 7 / (0|0);', (7 / 0) | 0],
    ['return 0 / (0|0);', (0 / 0) | 0],
    ['return i32((-7|0) / -0);', (-7 / -0) | 0],
    ['return i32((-7|0) / (1 - 1));', (-7 / 0) | 0],
    [`${TREE}return i32(d / (2 & 1));`, (-7 / 0) | 0],
    ['return ((5|0) / 0) << 1;', (5 / 0) << 1],
    ['let j: i32 = 3;\n  j = (5|0) / 0;\n  return j;', (5 / 0) | 0],
    ['return ii > 0 ? (5|0) / 0 : 3;', (5 / 0) | 0],
  ])('%s', (body, value) => {
    expect(valuesAt(program(body))).toEqual(at(value));
  });

  it('gives the value of a divisor that is zero at run time', () => {
    const constant = valuesAt(program(`${TREE}return i32(d / 0);`));
    expect(valuesAt(program(`${TREE}let z = 0;\n  return i32(d / z);`))).toEqual(constant);
  });

  it('gives 0 as a u32 too', () => {
    expect(valuesAt(program('return (7|0) / 0;', 'u32'))).toEqual(at(0));
    expect(valuesAt(program('return u32((7|0) / 0);', 'u32'))).toEqual(at(0));
  });

  it('refuses a dividend with two readings, as change 0202 says', () => {
    bothRefuse(
      program('return (3000000000|0) / 0;', 'u32'),
      'TS8003',
      '"3000000000|0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "/" ' +
        'does not say which value it means.',
    );
  });

  it('gives 0 as an array element, an index, a vector component and a counter', () => {
    expect(valuesAt(program('const a: array<i32, 2> = [(5|0) / 0, 1];\n  return a[0];'))).toEqual(
      at(0),
    );
    expect(
      valuesAt(program('const a: array<i32, 3> = [9, 8, 7];\n  return a[(1|0) / 0];')),
    ).toEqual(at(9));
    expect(valuesAt(program('return vec2i((5|0) / 0, 1).x;'))).toEqual(at(0));
    expect(
      valuesAt(
        program('let n = 0;\n  for (let q: i32 = (5|0) / 0; q < 8; q++) { n += 1; }\n  return n;'),
      ),
    ).toEqual(at(8));
  });

  it('is a constant at module scope', () => {
    for (const initializer of ['(5|0) / 0', 'i32((5|0) / 0)']) {
      const source = program('return K;', 'i32', `const K: i32 = ${initializer};\n`);
      expect(valuesAt(source)).toEqual(at(0));
      expect(bothTake(source).result.wgsl).toContain('const K: i32 = 0;');
    }
  });

  it('evaluates the dividend once', () => {
    const before = 'let c: i32 = 0;\nfunction g() {\n  c += 1;\n  return 5 | 0;\n}\n';
    const source = program('let q: i32 = g() / 0;\n  return c * 10 + q;', 'i32', before);
    expect(valuesAt(source)).toEqual(at(10));
  });

  it('leaves no constant division by zero for a target to evaluate', () => {
    const { wgsl } = bothTake(program('return 7 / (0|0);')).result;
    expect(wgsl).toContain('return 0;');
    expect(wgsl).not.toContain('/ 0');
  });
});

describe('the other divisions by a constant 0 keep their value', () => {
  it('keeps the dividend beside a typed operand, as WGSL does', () => {
    expect(valuesAt(program('return ii / 0;'))).toEqual(at(9));
    expect(valuesAt(program('return i32(7) / 0;'))).toEqual(at(7));
    expect(valuesAt(program('return vi / 0;', 'u32'))).toEqual(at(9));
    expect(valuesAt(program('return ii % 0;'))).toEqual(at(0));
  });

  it('keeps the infinity and the NaN of an f32', () => {
    expect(valuesAt(program('return 7 / 0;', 'f32'))).toEqual(at(Infinity));
    expect(valuesAt(program('return f32(-7|0) / 0;', 'f32'))).toEqual(at(-Infinity));
    expect(valuesAt(program('return 0. / 0.;', 'f32'))).toEqual(at(NaN));
    expect(valuesAt(program('return (5|0) / 0 > 3 ? 1 : 0;'))).toEqual(at(1));
  });

  it('refuses the quotient where no position states an integer type', () => {
    bothRefuse(
      program('return (-7|0) / 0;', 'f32'),
      'TS8003',
      '"-7|0" is an integer by its bit operator, and no operand of "(-7|0) / 0" has a declared ' +
        'type, so the "/" does not say which division it is. Write "f32(-7|0) / 0" for the ' +
        'float division.',
    );
  });
});
