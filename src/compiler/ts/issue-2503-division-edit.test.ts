import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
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
const LOW = 'let c = (2147483648|0);\n  let d = c;\n  ';
const N = 'let d = (-7|0);\n  ';
const A = 'let a = 1 << 30;\n  let b = a + a;\n  ';
const TS_D = 3000000000 | 0;
const LOWEST = 2147483648 | 0;
const TS_B = (2 ** 30 + 2 ** 30) | 0;

const NO_EDIT = "Declare the type of the division's operands to choose it.";

const division = (quotient: string, remedy = NO_EDIT, subject = 'd', by = 'its bit operator') =>
  `"${subject}" is an integer by ${by}, and no operand of "${quotient}" has a declared type, so ` +
  `the "/" does not say which division it is. ${remedy}`;

const integer = (edit: string): string => `Write "${edit}" for the integer division.`;
const float = (edit: string): string => `Write "${edit}" for the float division.`;

const value = (name: string, edit?: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${name}" agree, so ` +
  `the "/" does not say which value it means.${edit === undefined ? '' : ` Write "${edit}" for the i32 value.`}`;

type Named = readonly [body: string, quotient: string, edit: string, result: string, ts: number];

const namesEdit = ([body, quotient, edit, result, ts]: Named): void => {
  const remedy = edit.includes('f32(') ? float(edit) : integer(edit);
  bothRefuse(program(body, result), 'TS8003', division(quotient, remedy));
  expect(valuesAt(program(body.replace(quotient, edit), result))).toEqual(at(ts));
};

describe('a refused division names an edit only where it gives the value of TypeScript (#2503)', () => {
  it('names no edit for a divisor of 0 that an integer position reads', () => {
    expect((TS_D / 0) | 0).toBe(0);
    for (const [body, quotient] of [
      ['return (d / 0) | 0;', 'd / 0'],
      ['return ~(d / 0);', 'd / 0'],
      ['return d / 0;', 'd / 0'],
      ['const z = 0;\n  return (d / z) | 0;', 'd / z'],
      ['let z = 0|0;\n  return (d / z) | 0;', 'd / z'],
    ] as const) {
      bothRefuse(program(C + body), 'TS8003', division(quotient));
    }
    expect(valuesAt(program(`${C}return i32(d) / 0 | 0;`))).toEqual(at(TS_D));
  });

  it('keeps the float edit of a divisor of 0 where an f32 or a comparison reads it', () => {
    namesEdit([`${C}return d / 0;`, 'd / 0', 'f32(i32(d)) / 0', 'f32', -Infinity]);
    namesEdit([
      `${C}let q = d / 0;\n  return q > 5 ? 1 : 0;`,
      'd / 0',
      'f32(i32(d)) / 0',
      'i32',
      TS_D / 0 > 5 ? 1 : 0,
    ]);
  });

  it('names no edit for the lowest i32 by -1 where a declared i32 reads the quotient', () => {
    expect(LOWEST / -1).toBe(2147483648);
    for (const [body, quotient] of [
      ['return d / -1;', 'd / -1'],
      ['let x: i32 = d / -1;\n  return x;', 'd / -1'],
      ['return d / -1 + 1;', 'd / -1'],
      ['let m = (-1|0);\n  return d / m;', 'd / m'],
    ] as const) {
      bothRefuse(program(LOW + body), 'TS8003', division(quotient));
    }
    expect(valuesAt(program(`${LOW}return i32(d) / -1;`))).toEqual(at(LOWEST));
  });

  it('keeps the i32 edit by -1 where a conversion wraps it, and for any other dividend', () => {
    const wrapped = (LOWEST / -1) | 0;
    namesEdit([`${LOW}return (d / -1) | 0;`, 'd / -1', 'i32(d) / -1', 'i32', wrapped]);
    namesEdit([`${LOW}return i32(d / -1);`, 'd / -1', 'i32(d) / -1', 'i32', wrapped]);
    namesEdit([`${LOW}return (d / -1) >> 1;`, 'd / -1', 'i32(d) / -1', 'i32', wrapped >> 1]);
    namesEdit([`${C}return d / -1;`, 'd / -1', 'i32(d) / -1', 'i32', TS_D / -1]);
    namesEdit([`${LOW}return d / -2;`, 'd / -2', 'i32(d) / -2', 'i32', LOWEST / -2]);
  });

  it('names no float edit whose rounding a comparison or a conversion sees', () => {
    expect(TS_D / 3 < -431655765).toBe(true);
    const compared = `${C}let q = d / 3;\n  return q < -431655765 ? 1 : 0;`;
    bothRefuse(program(compared), 'TS8003', division('d / 3'));
    expect(valuesAt(program(compared.replace('d / 3', 'f32(i32(d)) / 3')))).toEqual(at(0));
    bothRefuse(program(`${C}return i32(d / 3 + 1);`), 'TS8003', division('d / 3'));
    expect((TS_D / 3 + 1) | 0).toBe(-431655764);
    expect(valuesAt(program(`${C}return i32(f32(i32(d)) / 3 + 1);`))).toEqual(at(-431655776));
  });

  it('names no float edit beside a run-time f32 that can equal the rounded quotient', () => {
    const body = `${C}let q = d / 3;\n  return q > f ? 1 : 0;`;
    bothRefuse(program(body), 'TS8003', division('d / 3'));
    expect(TS_D / 3 > -431655776).toBe(true);
    const edited = program(body.replace('d / 3', 'f32(i32(d)) / 3'));
    expect(valuesAt(edited, [-9, 7, -431655776])).toEqual(at(0));
  });

  it('names the i32 edit in place of a float edit that rounds, where i32() reads the quotient', () => {
    namesEdit([`${C}return i32(d / -3);`, 'd / -3', 'i32(d) / -3', 'i32', Math.trunc(TS_D / -3)]);
    namesEdit([
      `${C}let q = d / 3;\n  return i32(q);`,
      'd / 3',
      'i32(d) / 3',
      'i32',
      Math.trunc(TS_D / 3),
    ]);
  });

  it('keeps the float edit where the rounding changes nothing that is read', () => {
    namesEdit([
      `${C}let q = d / 3;\n  return q < 5 ? 1 : 0;`,
      'd / 3',
      'f32(i32(d)) / 3',
      'i32',
      TS_D / 3 < 5 ? 1 : 0,
    ]);
    namesEdit([
      `${N}let q = d / 2;\n  return q < -3 ? 1 : 0;`,
      'd / 2',
      'f32(d) / 2',
      'i32',
      -7 / 2 < -3 ? 1 : 0,
    ]);
    namesEdit([`${C}return d / 3;`, 'd / 3', 'f32(i32(d)) / 3', 'f32', Math.fround(TS_D / 3)]);
    namesEdit([`${N}return d / 2 + f;`, 'd / 2', 'f32(d) / 2', 'f32', -7 / 2 + 1.5]);
  });

  it('names no float edit that u32() reads below 0, where a conversion of an f32 stops at 0', () => {
    expect((-7 / 2 / 1) >>> 0).toBe(4294967293);
    bothRefuse(program(`${N}return u32(d / 2 / 1);`, 'u32'), 'TS8003', division('d / 2'));
    expect(valuesAt(program(`${N}return u32(f32(d) / 2 / 1);`, 'u32'))).toEqual(at(0));
  });

  it('names no declaration for a /= by a divisor that can be 0', () => {
    const said = (divisor: string, remedy = ''): string =>
      `"d" is an integer by its bit operator, and no operand of "d /= ${divisor}" has a declared ` +
      `type, so the "/=" does not say which division it is.${remedy}`;
    bothRefuse(program(`${N}d /= 0;\n  return d;`), 'TS8003', said('0'));
    expect(valuesAt(program('let d: i32 = (-7|0);\n  d /= 0;\n  return d;'))).toEqual(at(-7));
    bothRefuse(
      program(`${N}d /= 2;\n  return d;`),
      'TS8003',
      said('2', ` ${integer('let d: i32 = (-7|0)')}`),
    );
    expect(valuesAt(program('let d: i32 = (-7|0);\n  d /= 2;\n  return d;'))).toEqual(at(-3));
  });

  it('gives both refusals of a module no edit where one of them names none', () => {
    bothRefuse(program(`${C}let x = (d / 0) | 0;\n  return x + ((d / 7) | 0);`), 'TS8003', [
      division('d / 0'),
      division('d / 7', 'Write i32(…) or u32(…) around "d" to choose the division.'),
    ]);
  });
});

const module = (body: string, before = '', after = '', result = 'i32'): string =>
  `"use typeshade";\n${before}export function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${body}\n}\n${after}`;

describe('the value of a named edit is followed to every place that reads it (#2503)', () => {
  const G = 'let c = (3000000000|0);\n  let d = c;\n  return d / 3;\n}\n';

  it.each([
    [
      'the variable of a for',
      module(`${C}for (let q = d / 3; q < -431655765;) {\n    return 1;\n  }\n  return 0;`),
    ],
    [
      'a call of an exported function',
      module('return g() < -431655765 ? 1 : 0;', `export function g() {\n  ${G}`),
    ],
    [
      'a call of a function with an f32 result',
      module('return g() < -431655765 ? 1 : 0;', `function g(): f32 {\n  ${G}`),
    ],
    [
      'an f32 parameter',
      module(
        `${C}return h(d / 3);`,
        'function h(x: f32): i32 {\n  return x < -431655765 ? 1 : 0;\n}\n',
      ),
    ],
  ])('names no float edit that rounds through %s', (_, source) => {
    bothRefuse(source, 'TS8003', division('d / 3'));
  });

  it('names no float edit for a constant that is declared below its reader', () => {
    bothRefuse(
      module(
        'return q < -431655765 ? 1 : 0;',
        '',
        'const c = (3000000000|0) + 0;\nconst d = c;\nconst q = d / 3;\n',
      ),
      'TS8003',
      division('d / 3'),
    );
  });

  it('keeps the float edit of a counter whose start an f32 holds exactly', () => {
    const body =
      'const k = 7;\n  let z: i32 = k;\n  let n = 0;\n  for (let q = k / 2; q < 6; q++) {\n    n += 1;\n  }\n  return n + z;';
    bothRefuse(
      program(body),
      'TS8003',
      '"k" is an i32 where another line reads it, and no operand of "k / 2" has a declared type, ' +
        `so the "/" does not say which division it is. ${float('f32(k) / 2')}`,
    );
    expect(valuesAt(program(body.replace('k / 2', 'f32(k) / 2')))).toEqual(at(10));
  });

  it('names no float edit of a variable stored again where 1 more is lost in an f32', () => {
    const body = `${LOW}let q = d / 2;\n  q = q + 1;\n  return i32(q);`;
    bothRefuse(program(body), 'TS8003', division('d / 2'));
    expect((LOWEST / 2 + 1) | 0).toBe(-1073741823);
    expect(valuesAt(program(body.replace('d / 2', 'f32(i32(d)) / 2')))).toEqual(at(-1073741824));
  });

  it('names the i32 edit through the variable of a for that a bit operator reads', () => {
    namesEdit([
      `${C}for (let q = d / 3; ii < 5;) {\n    return q | 0;\n  }\n  return 0;`,
      'd / 3',
      'i32(d) / 3',
      'i32',
      (TS_D / 3) | 0,
    ]);
  });

  it('names no u32 edit whose bits a >> reads as a negative number in TypeScript', () => {
    bothRefuse(
      program(`${C}return (d / 1) >> 1;`, 'u32'),
      'TS8003',
      division('d / 1', 'Write i32(…) around "d" to choose the division.'),
    );
  });

  it('names no i32 edit in place of a float edit where later arithmetic can wrap it', () => {
    const body = 'let d = (2147483647|0);\n  let q = d / 1;\n  q = q + 1;\n  return q > 0 ? 1 : 0;';
    bothRefuse(program(body), 'TS8003', division('d / 1'));
    expect(valuesAt(program(body.replace('d / 1', 'i32(d) / 1')))).toEqual(at(0));
  });

  it.each([
    ['a dead store', 'd / -1294967296', 'let y = i32(x * 100000001);\n  x = 0;\n  return y;'],
    ['a large step', 'd / -1294967296', 'x += 16777216;\n  return i32(x);'],
    [
      'a step, then a product of a copy',
      'd / -1294967296',
      'x++;\n  let y = x;\n  y *= 100000001;\n  return i32(y);',
    ],
    [
      'a step in a loop that the step does not count',
      'd / -1294967296',
      'for (let i = 0; i < 100000; i++) {\n    x += 255;\n  }\n  return i32(x);',
    ],
    ['a product', 'd / 32768', 'x *= 100000;\n  return i32(x);'],
    [
      'a loop',
      'd / -1294967296',
      'for (let i = 0; i < 40; i++) {\n    x *= 3;\n  }\n  return i32(x);',
    ],
  ])('names no float edit of a variable that is stored again by %s', (_, quotient, rest) => {
    bothRefuse(program(`${C}let x = ${quotient};\n  ${rest}`), 'TS8003', division(quotient));
  });

  it.each([
    ['q = q + 1;\n  return (q / 2) | 0;', 'd / 1', 'let d = (2147483647|0);\n  '],
    ['q++;\n  return (q % 7) | 0;', 'd / 1', 'let d = (2147483647|0);\n  '],
    [
      'for (; q > 0; q += 255) {\n    if (q > 20000000) {\n      break;\n    }\n  }\n  return i32(q);',
      'd / -1294967296',
      C,
    ],
  ])('names no edit where a later store leaves the exact range: %s', (rest, quotient, setup) => {
    const { compiler, editor } = bothHalves(program(`${setup}let q = ${quotient};\n  ${rest}`));
    expect(editor).toEqual(compiler);
    expect(compiler).toContain(`typeshade TS8003: ${division(quotient)}`);
  });

  it('keeps the edit of a copy of a stepped variable that is stepped too', () => {
    namesEdit([
      `${C}let x = d / -1294967296;\n  x++;\n  let y = x;\n  y++;\n  return i32(y);`,
      'd / -1294967296',
      'f32(i32(d)) / -1294967296',
      'i32',
      3,
    ]);
  });

  it('keeps the edit of a variable whose later stores do not read it', () => {
    const exact = TS_D / 7;
    namesEdit([
      `${C}let x = d / 7;\n  let y = x;\n  y = 2;\n  return i32(x);`,
      'd / 7',
      'f32(i32(d)) / 7',
      'i32',
      exact,
    ]);
    namesEdit([
      `${C}let x = 0;\n  x = d / 3;\n  return x | 0;`,
      'd / 3',
      'i32(d) / 3',
      'i32',
      (TS_D / 3) | 0,
    ]);
    namesEdit([
      `${C}let x = d / 512;\n  x++;\n  return i32(x);`,
      'd / 512',
      'f32(i32(d)) / 512',
      'i32',
      TS_D / 512 + 1,
    ]);
  });

  it('names no edit where a /= divides the quotient by a divisor that can be 0', () => {
    const { compiler, editor } = bothHalves(
      program(`${C}let x = d / 3;\n  x /= ii;\n  return x | 0;`),
    );
    expect(editor).toEqual(compiler);
    expect(compiler).toContain(`typeshade TS8003: ${division('d / 3')}`);
    expect(((TS_D / 3 / 0) | 0) === 0).toBe(true);
  });

  it('follows a chain of bindings that read each other twice in bounded time', () => {
    const chain = Array.from(
      { length: 24 },
      (_, i) => `let x${String(i + 1)} = x${String(i)} + x${String(i)};\n  `,
    ).join('');
    const started = performance.now();
    bothRefuse(
      program(`${C}let x0 = d / 3;\n  ${chain}return x24;`, 'f32'),
      'TS8003',
      division('d / 3'),
    );
    expect(performance.now() - started).toBeLessThan(20000);
  });

  it('names the i32 edit where an f32 cannot hold the largest i32', () => {
    namesEdit([
      'let d = (2147483647|0);\n  let q = d / 1;\n  return i32(q);',
      'd / 1',
      'i32(d) / 1',
      'i32',
      2147483647,
    ]);
  });
});

describe('a refused tree quotient names no edit where the divisor can be 0 (#2504)', () => {
  const READERS: readonly (readonly [string, (q: number) => number, string])[] = [
    ['return (b / ii) | 0;', (q) => q | 0, 'return (i32(b) / ii) | 0;'],
    ['return ~(b / ii);', (q) => ~q, 'return ~(i32(b) / ii);'],
    ['return b / ii;', (q) => q | 0, 'return i32(b) / ii;'],
  ];

  it.each(READERS)('names none by a typed i32 parameter: %s', (body, read, edited) => {
    bothRefuse(program(A + body), 'TS8003', value('b'));
    expect(valuesAt(program(A + edited), [-9, 7, 1.5])).toEqual(at(read(TS_B / -9)));
    expect(read(TS_B / 0)).toBe(read(0));
    expect(valuesAt(program(A + edited), [0, 7, 1.5])).toEqual(at(read(TS_B)));
  });

  it('names none by a typed u32 parameter', () => {
    const body = 'let a = (3000000000|0);\n  return a / vi;';
    bothRefuse(
      program(body, 'u32'),
      'TS8003',
      `"a" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "/" does not ` +
        'say which value it means.',
    );
    const edited = program(body.replace('a / vi', 'u32(a) / vi'), 'u32');
    expect(valuesAt(edited, [0, 7, 0])).toEqual(at(Math.trunc(3000000000 / 7)));
    expect(valuesAt(edited, [0, 0, 0])).toEqual(at(3000000000));
  });

  it('names the edit by a divisor that is proven not 0', () => {
    for (const [setup, divisor, by] of [
      ['', '9', 9],
      ['const z = 9;\n  ', 'z', 9],
      ['let z: i32 = 9;\n  ', 'z', 9],
      ['', '(ii | 1)', -9],
      ['let z = ii | 1;\n  ', 'z', -9],
      ['', 'i32(vi | 2)', 7],
    ] as const) {
      const body = `${A}${setup}return (b / ${divisor}) | 0;`;
      bothRefuse(program(body), 'TS8003', value('b', 'i32(b)'));
      expect(valuesAt(program(body.replace('(b /', '(i32(b) /')))).toEqual(at((TS_B / by) | 0));
    }
  });

  it('names none where a store, a guard or -1 leaves the divisor unproven', () => {
    for (const body of [
      'let z: i32 = 9;\n  z = ii;\n  return (b / z) | 0;',
      'let z: i32 = 9;\n  if (ii > 0) {\n    z -= 9;\n  }\n  return (b / z) | 0;',
      'if (ii !== 0) {\n    return (b / ii) | 0;\n  }\n  return 0;',
      'return b / (ii | 1);',
      'return b / -1;',
    ]) {
      bothRefuse(program(A + body), 'TS8003', value('b'));
    }
    expect(valuesAt(program(`${A}return i32(b) / (ii | 1);`), [-1, 7, 1.5])).toEqual(at(TS_B));
    expect(TS_B / -1).toBe(2147483648);
  });

  it.each([
    [
      'a store above the declaration',
      'w();\n  ',
      'k',
      'function w(): void {\n  k = 0;\n}\nlet k: i32 = 3;\n',
    ],
    ['a constant that wraps to 0', 'let k = i32(65536) * 65536;\n  ', 'k', ''],
    ['a sum that wraps', 'let g = i32(2147483647);\n  let k = (g + 1) / i32(2);\n  ', 'k', ''],
  ])('names none where the divisor is not the number it seems: %s', (_, setup, divisor, before) => {
    bothRefuse(module(`${A}${setup}return (b / ${divisor}) | 0;`, before), 'TS8003', value('b'));
  });

  it('names none where a closure above the declaration stores to it, or a minus wraps', () => {
    for (const setup of [
      'const w = () => {\n    k = 0;\n  };\n  let k: i32 = 3;\n  w();\n  return (b / k) | 0;',
      'let k = i32(-2147483648);\n  return (b / -k) | 0;',
    ]) {
      bothRefuse(module(A + setup, 'let k: i32 = 5;\n'), 'TS8003', value('b'));
    }
  });

  it('names the edit beside a loop variable of another function with the same name', () => {
    const before =
      'function s(): i32 {\n  let n: i32 = 0;\n  for (let k = 0; k < 2; k++) {\n    n += 1;\n  }\n  return n;\n}\n';
    const body = `${A}let k = 3;\n  return (b / k) | 0;`;
    bothRefuse(module(body, before), 'TS8003', value('b', 'i32(b)'));
    expect(valuesAt(module(body.replace('(b /', '(i32(b) /'), before))).toEqual(at((TS_B / 3) | 0));
  });

  it('names none by u32() of a negative float, which is 0 on the device', () => {
    bothRefuse(
      program('let a = (3000000000|0);\n  let h = -3.0;\n  return a / u32(h);', 'u32'),
      'TS8003',
      `"a" is 3000000000 on its u32 bits and ${String(TS_D)} in TypeScript, so the "/" does not ` +
        'say which value it means.',
    );
  });

  it('proves a divisor of a long chain once for each name', () => {
    const chain = Array.from(
      { length: 24 },
      (_, i) => `let k${String(i + 1)} = k${String(i)} | k${String(i)};\n  `,
    ).join('');
    const started = performance.now();
    bothRefuse(
      program(`${A}let k0 = ii | 1;\n  ${chain}return (b / k24) | 0;`),
      'TS8003',
      value('b'),
    );
    expect(performance.now() - started).toBeLessThan(20000);
  });

  it.each([
    ['let d = (5|0);\n  let q = d / 7;\n  q--;\n  return q > vi ? 1 : 0;', 'd / 7'],
    [
      'let d = (1073741824|0);\n  let n = 0;\n  let q = d / 1;\n  for (; q > 0; q = q + 256) {\n' +
        '    n++;\n    if (n > 5000000) {\n      break;\n    }\n  }\n  return (q / 2) | 0;',
      'd / 1',
    ],
    [
      'let d = (2147483000|0);\n  let q = d / 1;\n  for (let i = 0; i < 1000; i++) {\n' +
        '    const y = q + 1;\n    q = y;\n  }\n  return (q / 2) | 0;',
      'd / 1',
    ],
    [
      'let d = (3000000000|0);\n  const w = 1.00000001;\n  let q = d / -1294967296;\n' +
        '  return q < w ? 1 : 0;',
      'd / -1294967296',
    ],
  ])('names no edit where a step can wrap, or f32 rounds the other side: %s', (body, quotient) => {
    bothRefuse(program(body), 'TS8003', division(quotient));
  });
});
