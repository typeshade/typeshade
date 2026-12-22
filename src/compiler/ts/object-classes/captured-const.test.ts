// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

type Case = readonly [form: string, body: string, value: number, before?: string];

const check = (cases: readonly Case[]): void => {
  for (const [form, body, value, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }
};

describe('a const captured through an object literal keeps its constant (issue #2437, Rule 8.17)', () => {
  check([
    [
      'an integer const in an i32 method',
      'const n = 2;\nconst o = { m(): i32 { return n * 3; } };\nreturn f32(o.m());',
      6,
    ],
    [
      'an integer const as an index',
      'const n = 1;\nconst arr = [1., 2., 3.];\nconst o = { m(): f32 { return arr[n]; } };\n' +
        'return o.m();',
      2,
    ],
    [
      'a constant expression of integers',
      'const n = 1 + 1;\nconst o = { m(): i32 { return n * 3; } };\nreturn f32(o.m());',
      6,
    ],
    [
      'one const read as i32, as u32 and as f32',
      'const n = 2;\nconst o = {\n  a(): i32 { return n * 3; },\n' +
        '  b(): u32 { return n + u32(3); },\n  c(): f32 { return n * 1.5; },\n};\n' +
        'return f32(o.a()) + f32(o.b()) + o.c();',
      14,
    ],
    [
      'an integer const that bounds a loop',
      'const n = 3;\nconst o = { m(): f32 {\n  let s = 0.;\n' +
        '  for (let i = 0; i < n; i++) { s += 1.; }\n  return s;\n} };\nreturn o.m();',
      3,
    ],
    [
      'an i32 const that bounds a loop',
      'const n: i32 = 3;\nconst o = { m(): f32 {\n  let s = 0.;\n' +
        '  for (let i = 0; i < n; i++) { s += 1.; }\n  return s;\n} };\nreturn o.m();',
      3,
    ],
    [
      'a getter',
      'const n = 2;\nconst o = { get m(): i32 { return n * 3; } };\nreturn f32(o.m);',
      6,
    ],
    [
      'a local function of the method',
      'const n = 2;\n' +
        'const o = { m(): i32 { const k = (): i32 => n * 3; return k(); } };\nreturn f32(o.m());',
      6,
    ],
    [
      'a method of a nested literal',
      'const n = 2;\nconst o = { m(): i32 {\n  const p = { q(): i32 { return n * 3; } };\n' +
        '  return p.q();\n} };\nreturn f32(o.m());',
      6,
    ],
    [
      'the instances of a generic function',
      'return g(2.5, 1.) + g(i32(5), 3.);',
      16,
      'function g<T>(x: T, y: f32): f32 {\n  const n = 2;\n' +
        '  const o = { m(): i32 { return n * 3; } };\n  return f32(o.m()) + y;\n}\n',
    ],
    [
      'a let that the method reads as an i32',
      'let n = 2;\nconst o = { m(): i32 { return n * 3; } };\nreturn f32(o.m());',
      6,
    ],
    [
      'a let that the method writes and returns as an i32',
      'let n = 2;\nconst o = { m(): i32 { n = n + 1; return n; } };\nreturn f32(o.m() + n);',
      6,
    ],
    [
      'an integer const divided in the method',
      'const n = 7;\nconst o = { m(): f32 { return n / 2; } };\nreturn o.m();',
      3.5,
    ],
    [
      'a float const beside it',
      'const n = 2.;\nconst o = { m(): f32 { return n * 3.; } };\nreturn o.m();',
      6,
    ],
  ]);
});

describe('a const captured by a function handed to a call keeps its constant (issue #2437, Rule 8.17)', () => {
  const ap = 'function ap(g: () => i32): i32 { return g() + 1; }\n';
  check([
    ['an arrow function', 'const n = 2;\nreturn f32(ap((): i32 => n * 3));', 7, ap],
    ['an arrow function with no result type', 'const n = 2;\nreturn f32(ap(() => n * 3));', 7, ap],
    ['a let that the arrow reads', 'let n = 2;\nreturn f32(ap((): i32 => n * 3));', 7, ap],
    [
      'the callback of map',
      'const n = 1;\nconst a = [1., 2., 3.];\nconst b = a.map((x) => x * a[n]);\nreturn b[2];',
      6,
    ],
    [
      'a generic local function',
      'const n = 2;\nconst k = <T>(x: T): i32 => n * 3;\nreturn f32(k(1.));',
      6,
    ],
  ]);
});

describe('a let written before the literal exists has no constant (issue #2437, Rule 8.17)', () => {
  const steps = '{\n  let s = 0.;\n  for (let i = 0; i < 8; i += n) { s += 1.; }\n  return s;\n}';
  check([
    [
      'the step of a loop in a method',
      `let n: i32 = 2;\nn = 4;\nconst o = { m(): f32 ${steps} };\nreturn o.m();`,
      2,
    ],
    [
      'the step of a loop in a local function of the method',
      'let n: i32 = 2;\nn = 4;\n' +
        `const o = { m(): f32 { const k = (): f32 => ${steps}; return k(); } };\nreturn o.m();`,
      2,
    ],
    [
      'the step of a loop in an arrow function handed to a call',
      `let n: i32 = 2;\nn = 4;\nreturn ap((): f32 => ${steps});`,
      2,
      'function ap(g: () => f32): f32 { return g(); }\n',
    ],
    [
      'the counter of the loop around the literal',
      `let t = 0.;\nfor (let n = 1; n < 4; n++) {\n  const o = { m(): f32 ${steps} };\n` +
        '  t += o.m();\n}\nreturn t;',
      15,
    ],
    [
      'a shift amount',
      'let n: u32 = 40;\nn = 3;\nconst o = { m(x: i32): i32 { return x << n; } };\n' +
        'return f32(o.m(1));',
      8,
    ],
    [
      'the condition of a while',
      'let b = true;\nb = false;\n' +
        'const o = { m(): f32 { let s = 1.; while (b) { s += 1.; } return s; } };\nreturn o.m();',
      1,
    ],
  ]);
});

describe('a captured const that is no integer everywhere stays refused (Rules 5.1 and 12.5)', () => {
  const mismatch = (member: string): string =>
    `Function "${member}" return type mismatch: declared i32, got f32.`;
  const division =
    '"n" is an i32 where another line reads it, and no operand of "n / 2" has a declared type, ' +
    'so the "/" does not say which division it is. Write "f32(n) / 2" for the float division.';
  it.each([
    ['const n = 2.5;\nconst o = { m(): i32 { return n * 2; } };\nreturn f32(o.m());'],
    ['const n = 7;\nconst o = { m(): i32 { return n / 2; } };\nreturn f32(o.m());'],
  ] as const)('a method that returns a float as an i32: %s', (body) => {
    const source = fragmentProgram(body);
    const at = String(source.indexOf(' { m()'));
    bothRefuse(source, 'TS8003', mismatch(`ObjectLiteral_${at}.m`));
  });
  it.each([
    [
      'the function divides',
      'const n = 1;\nconst o = { m(): i32 { return n; } };\nreturn f32(o.m()) + n / 2;',
    ],
    [
      'the method divides',
      'const n = 1;\nconst o = { m(): f32 { return n / 2; } };\nconst k: i32 = n;\n' +
        'return o.m() + f32(k);',
    ],
    [
      'a sibling method divides',
      'const n = 1;\nconst o = { m(): f32 { return n / 2; }, k(): i32 { return n; } };\n' +
        'return o.m() + f32(o.k());',
    ],
    [
      'a local function of the method reads it',
      'const n = 1;\nconst o = { m(): i32 { const p = (): i32 => n; return p(); } };\n' +
        'return f32(o.m()) + n / 2;',
    ],
    [
      'the function divides the source of the captured const',
      'const n = 1;\nconst m = n + 1;\nconst o = { k(): i32 { return m; } };\n' +
        'return f32(o.k()) + n / 2;',
    ],
  ] as const)('a const read as an i32 and divided: %s', (_, body) => {
    bothRefuse(fragmentProgram(body), 'TS8003', division);
  });
});
