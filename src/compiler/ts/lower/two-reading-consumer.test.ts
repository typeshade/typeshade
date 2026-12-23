// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { compileModule } from '../../../core/oracle.js';

const program = (body: string, ret: string, top = ''): string =>
  `"use typeshade";\n${top}export function t(ii: i32, vi: u32): ${ret} {\n  ${body}\n}\n`;

const values = (source: string, args: readonly number[] = [0, 7]): unknown[] => {
  const { module } = bothTake(source).result;
  return (['O0', 'O1', 'O2'] as const).map((o) =>
    (
      compileModule(optimizeAt(module, o), { precision: 'f32' }).fns['t'] as (
        ...a: readonly number[]
      ) => unknown
    )(...args),
  );
};

const agreed = (source: string, value: number, args?: readonly number[]): void => {
  expect(values(source, args)).toEqual([value, value, value]);
};

const T = '3000000000 | 0';
const H = 'let h = 1 << 30;\n  ';

const unproven = (text: string, reader: string, edit = ''): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${text}" agree, ` +
  `so the ${reader} does not say which value it means.${edit}`;

const numbers = (text: string, u32: number, ts: number, reader: string, edit = ''): string =>
  `"${text}" is ${String(u32)} on its u32 bits and ${String(ts)} in TypeScript, so the ${reader} ` +
  `does not say which value it means.${edit}`;

const written = (type: string, place = 'the result of "t"'): string =>
  `"${type}" written for ${place}`;

describe('a conversion makes two readings one only where they are congruent (change 0202)', () => {
  it.each(['firstLeadingBit', 'extractBits'])('refuses u32() over %s of a tree', (name) => {
    const call = name === 'firstLeadingBit' ? `${name}(${T})` : `${name}(${T}, u32(28), u32(4))`;
    bothRefuse(program(`return u32(${call});`, 'u32'), 'TS8003', unproven(call, '"u32()"'));
    bothRefuse(program(`return ${call};`, 'u32'), 'TS8003', unproven(call, written('u32')));
  });

  it('gives the TypeScript value of firstLeadingBit for the converted argument', () => {
    agreed(program(`return firstLeadingBit(i32(${T}));`, 'i32'), 30);
  });

  it.each([
    ['countOneBits', 12],
    ['countLeadingZeros', 0],
    ['countTrailingZeros', 9],
    ['firstTrailingBit', 9],
    ['reverseBits', 7998285],
    ['dot4U8Packed', 83784],
  ] as const)('takes u32() over %s of a tree', (name, value) => {
    const args = name === 'dot4U8Packed' ? `${T}, ${T}` : T;
    agreed(program(`return u32(${name}(${args}));`, 'u32'), value);
  });

  it.each([
    ['reverseBits', 'u32', 'u32', ['(3000000000 | 0)']],
    ['firstTrailingBit', 'u32', 'u32', ['(3000000000 | 0)']],
    ['dot4I8Packed', 'i32', 'i32', ['(3000000000 | 0)', '(3000000000 | 0)']],
  ] as const)('names the conversion of %s, which compiles', (name, ret, type, args) => {
    const call = `${name}(${args.join(', ')})`;
    bothRefuse(
      program(`return ${call};`, ret),
      'TS8003',
      unproven(call, written(type), ` Write "${type}(${call})" for the ${type} value.`),
    );
    expect(values(program(`return ${type}(${call});`, ret))).toHaveLength(3);
  });

  it('takes the counting builtins over a wrapped i32 sum', () => {
    agreed(program(`${H}return u32(countOneBits(h + h));`, 'u32'), 1);
    agreed(program(`${H}return u32(reverseBits(h + h));`, 'u32'), 1);
  });

  it('takes a sign-reading builtin whose argument agrees at its own type', () => {
    const a = 'let a = -(5 | 0);\n  ';
    agreed(program(`${a}return extractBits(a, u32(28), u32(4));`, 'i32'), -1);
    agreed(program(`${a}return firstLeadingBit(a);`, 'i32'), 2);
  });
});

describe('a refusal over a Math call names no edit (change 0202)', () => {
  it.each([
    ['Math.max', `Math.max(${T}, 1)`, T],
    ['Math.abs', 'Math.abs(a)', 'a'],
  ] as const)('names no edit for an argument of %s', (name, call, text) => {
    bothRefuse(
      program(`let a = ${T};\n  return u32(${call});`, 'u32'),
      'TS8003',
      numbers(text, 3000000000, -1294967296, `"${name}"`),
    );
  });
});

describe('a builtin beside a typed argument whose tree agrees is taken (change 0202)', () => {
  it.each([
    ['const N = 1 << 4;\n  return min(ii, N - 1);', [3], 3],
    ['let a = 1 << 30;\n  return max(a, ii);', [3], 1073741824],
    ['const N = 1 << 4;\n  const k = min(ii, N);\n  return k;', [40], 16],
  ] as const)('takes %s', (body, args, value) => {
    agreed(program(body, 'i32'), value, [...args, 7]);
  });
});

describe('a bit operator beside a typed i32 keeps TypeScript’s value (change 0202)', () => {
  it.each([
    ['ii & (h + h)', -2147483648],
    ['ii ^ (h * 4)', -1],
  ] as const)('takes %s', (expression, value) => {
    agreed(program(`${H}return ${expression};`, 'i32'), value, [-1, 7]);
  });

  it('still refuses a sum beside a typed i32', () => {
    bothRefuse(
      program(`${H}return ii + (h + h);`, 'i32'),
      'TS8003',
      unproven('ii + (h + h)', written('i32'), ' Write "i32(ii + (h + h))" for the i32 value.'),
    );
  });
});

describe('a second sentence for one mistake is not added (change 0202)', () => {
  it('refuses a generic result once, at the caller', () => {
    const top = 'function pick<T>(a: T, b: T, c: bool): T { return c ? b : a; }\n';
    bothRefuse(
      program(`let h = ${T};\n  return pick(h, h, vi > 3) < 0;`, 'bool', top),
      'TS8003',
      numbers(
        'pick(h, h, vi > 3)',
        3000000000,
        -1294967296,
        '"<"',
        ' Write "i32(pick(h, h, vi > 3))" for the i32 value.',
      ),
    );
  });

  it('names no edit over a value of a type parameter, which the editor would refuse', () => {
    const top = 'function w<T extends number>(x: T): f32 { return f32(x); }\n';
    bothRefuse(
      program(`let h = ${T};\n  return w(h);`, 'f32', top),
      'TS8003',
      numbers('x', 3000000000, -1294967296, '"f32()"'),
    );
  });

  it('adds nothing for a setter parameter that has no type', () => {
    const top = 'class C { w: u32 = 0; set v(x) { this.w = x; } }\n';
    const source = program(`let c = new C();\n  c.v = ${T};\n  return c.w;`, 'u32', top);
    const { compiler, editor } = bothHalves(source);
    const needs = 'typeshade TS8002: The setter "C.v" needs a type for "x": write "set v(x: T)".';
    expect(compiler).toEqual([needs]);
    expect(editor.filter((line) => line.startsWith('typeshade'))).toEqual([needs]);
  });

  it('names each argument where two arguments of one constructor read the same', () => {
    const edit = ' Write "u32(h)" for the u32 value.';
    const at = (i: number) =>
      numbers(
        'h',
        3000000000,
        -1294967296,
        written('u32', `argument ${String(i)} of "vec2u"`),
        edit,
      );
    bothRefuse(program(`let h = ${T};\n  return vec2u(h, h).x;`, 'u32'), 'TS8003', [at(1), at(2)]);
  });
});

describe('each integer builtin over a tree names an edit that keeps the value (change 0202)', () => {
  it.each([
    ['abs', `abs(X)`, 1294967296],
    ['sign', `sign(X)`, -1],
    ['min', `min(X, 1)`, -1294967296],
    ['max', `max(X, 1)`, 1],
    ['clamp', `clamp(X, 0, 7)`, 0],
  ] as const)('refuses %s and takes i32() of its argument', (name, call, value) => {
    const tree = call.replace('X', `(${T})`);
    bothRefuse(
      program(`return ${tree};`, 'i32'),
      'TS8003',
      numbers(T, 3000000000, -1294967296, `"${name}"`, ` Write "i32(${T})" for the i32 value.`),
    );
    agreed(program(`return ${call.replace('X', `i32(${T})`)};`, 'i32'), value);
  });

  it.each([
    ['insertBits(X, X, u32(0), u32(4))', 'u32', 3000000000],
    ['select(X, 1, vi > 3)', 'u32', 1],
  ] as const)('takes u32() over %s', (call, ret, value) => {
    agreed(program(`return u32(${call.replaceAll('X', `(${T})`)});`, ret), value);
  });
});
