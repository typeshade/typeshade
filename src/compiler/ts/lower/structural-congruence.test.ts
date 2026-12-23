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
  ])('refuses %s and takes its edit', (_name, type, value, sentence, expected) => {
    const source = (v: string) => program('', type, `${LOOP}return ${v};`);
    bothRefuse(source(value), 'TS8003', sentence);
    expect(valuesAt(source(value.replace('(g', '(i32(g)')))).toEqual(at(expected >>> 0));
  });

  it('refuses a max with no edit, since a round of the loop can pass i32 (#2815)', () => {
    const source = program('', 'u32', `${LOOP}return u32(max(g, 1));`);
    bothRefuse(source, 'TS8003', unproven('g', 'max'));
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

describe('a linear accumulator past 2^53 under a conversion (change 0202)', () => {
  const STEP = 1073741825;
  const ROUNDS = 16777300;
  const loop = (bound: string, store: string) =>
    `let g = 1 << 30; for (let k = 0; k < ${bound}; k++) { ${store} } `;

  it('would give two values at a trip count the CPU reads', () => {
    let typed = G;
    let bits = G;
    for (let k = 0; k < ROUNDS; k++) {
      typed += STEP;
      bits = (bits + STEP) | 0;
    }
    expect([typed >>> 0, bits >>> 0]).toEqual([1082130432, 1090519124]);
  });

  it.each([
    ['u32(g)', 'ii', `g = g + ${STEP};`, 'u32', 'g'],
    ['a compound store', 'ii', `g += ${STEP};`, 'u32', 'g'],
    ['a sum', 'ii', `g = g + ${STEP};`, 'u32', 'g + 1'],
    ['i32()', 'ii', `g = g + ${STEP};`, 'i32', 'g'],
    ['a falling store', 'ii', `g = g - ${STEP};`, 'u32', 'g'],
    ['a constant trip count', `${ROUNDS}`, `g = g + ${STEP};`, 'u32', 'g'],
  ])('refuses %s with no edit', (_name, bound, store, type, value) => {
    bothRefuse(
      program('', type, `${loop(bound, store)}return ${type}(${value});`),
      'TS8003',
      unproven(value, `${type}()`),
    );
  });

  it.each([
    ['a small step', '', 's = s + 3;'],
    ['a step of the counter', '', 's = s + k;'],
    [
      'a masked element',
      'declare const xs: storage<array<u32>, "read">;',
      's = s + (xs[k] & 0xFFFF);',
    ],
  ])('takes %s', (_name, decls, store) => {
    bothTake(
      program(decls, 'u32', `let s = 0; for (let k = 0; k < ii; k++) { ${store} } return u32(s);`),
    );
  });

  it('takes a small step from a large start', () => {
    expect(valuesAt(program('', 'u32', `${loop('ii', 'g = g + 3;')}return u32(g);`))).toEqual(
      at(G),
    );
  });

  it('takes "g | 0" as an i32 result, with no edit that gives it back', () => {
    expect(valuesAt(program('', 'i32', `${LOOP}return g | 0;`))).toEqual(at(G));
  });

  it('names no edit where the only i32 edit is the text itself', () => {
    bothRefuse(
      program('', 'f32', `${LOOP}return f32(g | 0);`),
      'TS8003',
      unproven('g | 0', 'f32()'),
    );
  });
});

describe('a "g | 0" is taken only where the readings of g are proven (change 0202)', () => {
  const loop = (step: string) =>
    `let g = 1 << 30; for (let k = 0; k < ii; k++) { g = g + ${step}; } `;
  const QUADRATIC = loop('k * 1073741825');

  it('would give two values for the quadratic accumulator', () => {
    let typed = G;
    let bits = G;
    for (let k = 0; k < 10000; k++) {
      typed += k * 1073741825;
      bits = (bits + Math.imul(k, 1073741825)) | 0;
    }
    expect([typed | 0, bits]).toEqual([1123733872, 1123736824]);
  });

  it.each([
    ['g | 0', 'return g | 0;', 'g | 0', 'the result of "t"'],
    ['0 | g', 'return 0 | g;', '0 | g', 'the result of "t"'],
    ['a const', 'const r: i32 = g | 0; return r;', 'g | 0', '"r"'],
  ])('refuses %s over a quadratic accumulator', (_name, tail, value, place) => {
    bothRefuse(
      program('', 'i32', `${QUADRATIC}${tail}`),
      'TS8003',
      `The compiler cannot prove that the u32 bits and the TypeScript value of "${value}" ` +
        `agree, so the "i32" written for ${place} does not say which value it means.`,
    );
  });

  it.each(['return g | 0;', 'const r: i32 = g | 0; return r;'])(
    'takes a small step with "%s"',
    (tail) => {
      expect(valuesAt(program('', 'i32', `${loop('1')}${tail}`))).toEqual(at(G));
    },
  );
});

describe('a constant trip count is bounded exactly by 2^53 (change 0202)', () => {
  const source = (rounds: number) =>
    program(
      '',
      'u32',
      `let g = 1 << 30; for (let k = 0; k < ${rounds}; k++) { g = g + 1073741825; } return u32(g);`,
    );
  const typedAt = (rounds: number): number => (G + rounds * 1073741825) >>> 0;
  const bitsAt = (rounds: number): number => {
    let bits = G;
    for (let k = 0; k < rounds; k++) bits = (bits + 1073741825) | 0;
    return bits >>> 0;
  };

  it('takes a total below 2^53', () => {
    expect([typedAt(4194304), bitsAt(4194304)]).toEqual([1077936128, 1077936128]);
    expect(valuesAt(source(4194304))).toEqual(at(1077936128));
  }, 90000);

  it('refuses a total past 2^53', () => {
    expect(BigInt(G) + 8388608n * 1073741825n > 2n ** 53n).toBe(true);
    bothRefuse(source(8388608), 'TS8003', unproven('g', 'u32()'));
  });
});
