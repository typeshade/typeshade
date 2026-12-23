// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const program = (body: string, helpers = ''): string =>
  `"use typeshade";\n${helpers}\nexport function t(ii: i32, vi: u32, f: f32): f32 {\n  ${body}\n}\n`;

const K = 'let h = (1 << 30);\n  let k = i32(h + h);\n  ';
const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const valuesAt = (source: string, args: readonly unknown[]): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

const NO_EDIT = (subject: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${subject}" agree, ` +
  `so the "abs" does not say which value it means.`;

const ABS = 'function g(p: i32): i32 {\n  return abs(p);\n}';
const ABS_VEC = 'function g(p: vec2<i32>): i32 {\n  return abs(p).x;\n}';
const W = 'const w = vec2<i32>(k, 1);\n  ';
const LOW = 'function low(p: i32): bool {\n  return f32(p) < -2147483000.;\n}';
const LET_W = 'let w = vec2<i32>(k, 1);\n  ';
const ADD = 'function add(a: i32, b: i32 = 1 << 30): i32 {\n  return a + b;\n}';
const A = 'const a: array<i32, 2> = [k, 1];\n  ';

type Refused = readonly [name: string, body: string, subject: string, helpers?: string];
type Taken = readonly [name: string, body: string, value: number, helpers?: string];

const REFUSED: readonly Refused[] = [
  ['a store after the abs', 'let a = abs(k);\n  k = 1;\n  return f32(a);', 'k'],
  [
    'a component store after the abs',
    `${LET_W}let a = abs(w);\n  w.y = 2;\n  return f32(a.x);`,
    'w',
  ],
  ['a store of another component before the abs', `${LET_W}w.y = 2;\n  return f32(abs(w).x);`, 'w'],
  ['a store of the minimum', 'let j = 1;\n  j = k;\n  return f32(abs(j));', 'j'],
  [
    'a store of the minimum in both branches',
    'let j = 1;\n  if (ii > 0) {\n    j = k;\n  } else {\n    j = i32(h + h);\n  }\n  return f32(abs(j));',
    'j',
  ],
  ['a compound store that reaches the minimum', 'k += 1;\n  k -= 1;\n  return f32(abs(k));', 'k'],
  [
    'a store in a branch that leaves',
    'if (ii > 0) {\n    k = 1;\n    return 1.;\n  }\n  return f32(abs(k));',
    'k',
  ],
  ['a ternary', 'return f32(abs(ii > 0 ? k : k));', 'ii > 0 ? k : k'],
  [
    'a ternary of vectors',
    'return f32(abs(ii > 0 ? vec2<i32>(k, 1) : vec2<i32>(k, 2)).x);',
    'ii > 0 ? vec2<i32>(k, 1) : vec2<i32>(k, 2)',
  ],
  [
    'a ternary whose arms hold the minimum in two components',
    'return f32(abs(ii > 0 ? vec2<i32>(k, 1) : vec2<i32>(1, k)).x);',
    'ii > 0 ? vec2<i32>(k, 1) : vec2<i32>(1, k)',
  ],
  ['a select', 'return f32(abs(select(k, k, ii > 0)));', 'select(k, k, ii > 0)'],
  ['a negation', 'return f32(abs(-k));', '-k'],
  ['a sum', 'return f32(abs(k + 0));', 'k + 0'],
  [
    'a sum that reaches the minimum',
    'return f32(abs(i32(-2147483647) - 1));',
    'i32(-2147483647) - 1',
  ],
  ['a product', 'return f32(abs(k * 1));', 'k * 1'],
  ['an integer quotient', 'return f32(abs(k / 1));', 'k / 1'],
  ['a shift', 'return f32(abs(i32(1) << 31));', 'i32(1) << 31'],
  ['a negated vector', 'return f32(abs(-vec2<i32>(k, 1)).x);', '-vec2<i32>(k, 1)'],
  ['a scaled vector', 'return f32(abs(vec2<i32>(k, 1) * 1).x);', 'vec2<i32>(k, 1) * 1'],
  ['a component', `${W}return f32(abs(w.x));`, 'w.x'],
  ['a colour component', `${W}return f32(abs(w.r));`, 'w.r'],
  ['an indexed component', `${W}return f32(abs(w[0]));`, 'w[0]'],
  ['a swizzle', `${W}return f32(abs(w.xy).x);`, 'w.xy'],
  ['a component of a constructor', 'return f32(abs(vec2<i32>(k, 1).x));', 'vec2<i32>(k, 1).x'],
  [
    'a component in a constructor',
    `${W}return f32(abs(vec2<i32>(w.x, 1)).x);`,
    'vec2<i32>(w.x, 1)',
  ],
  [
    'a type alias',
    'const w: V = vec2<i32>(k, 1);\n  return f32(abs(w).x);',
    'w',
    'type V = vec2<i32>;',
  ],
  ['a parameter', 'return f32(g(k));', 'p', ABS],
  ['a vector parameter', 'return f32(g(vec2<i32>(k, 1)));', 'p', ABS_VEC],
  ['a parameter that one of two calls gives the minimum', 'return f32(g(ii) + g(k));', 'p', ABS],
  [
    'a parameter through two calls',
    'return f32(q(k));',
    'p',
    `${ABS}\nfunction q(p: i32): i32 {\n  return g(p);\n}`,
  ],
  ['a result', 'return f32(abs(id(k)));', 'id(k)', 'function id(p: i32): i32 {\n  return p;\n}'],
  ['an array element', `${A}return f32(abs(a[0]));`, 'a[0]'],
  [
    'an element of an array constructor',
    'const a = array<i32, 2>(k, 1);\n  return f32(abs(a[0]));',
    'a[0]',
  ],
  [
    'an array element beside a store of another',
    'let a: array<i32, 2> = [k, 1];\n  a[1] = 3;\n  return f32(abs(a[0]));',
    'a[0]',
  ],
  [
    'a switch whose clauses store the minimum',
    'let j = 1;\n  switch (ii) {\n    case 1: {\n      j = k;\n      break;\n    }\n    default: {\n      j = k;\n    }\n  }\n  return f32(abs(j));',
    'j',
  ],
  [
    'a decrement that reaches the minimum',
    'let j = i32(-2147483647);\n  j--;\n  return f32(abs(j));',
    'j',
  ],
  ['a complement', 'return f32(abs(~i32(2147483647)));', '~i32(2147483647)'],
  ['a bit operator', 'return f32(abs((k | 0) ^ 0));', '(k | 0) ^ 0'],
  [
    'a sum after a loop that a run-time value breaks',
    'let s = 0;\n  for (let i = 0; i < 3; i++) {\n    if (ii > 3) {\n      break;\n    }\n    s += 1;\n  }\n  return f32(abs(k + 0)) + f32(s);',
    'k + 0',
  ],
  [
    'a parameter in a loop of the function',
    'return f32(g(k));',
    'p',
    'function g(p: i32): i32 {\n  let s = 0;\n  for (let i = 0; i < 2; i++) {\n    s += abs(p);\n  }\n  return s;\n}',
  ],
  [
    'a parameter beside a guard on another one',
    'return f32(g(k, ii));',
    'p',
    'function g(p: i32, q: i32): i32 {\n  if (q > 0) {\n    return 1;\n  }\n  return abs(p);\n}',
  ],
  ['a parameter of an arrow', 'const g = (p: i32): i32 => abs(p);\n  return f32(g(k));', 'p'],
  [
    'an abs in a parameter default',
    'return f32(g(0));',
    'i32(-2147483648)',
    'function g(p: i32, q: i32 = abs(i32(-2147483648))): i32 {\n  return p + q;\n}',
  ],
  [
    'a default that a written undefined takes',
    'return f32(abs(add(1 << 30, undefined)));',
    'add(1 << 30, undefined)',
    ADD,
  ],
  [
    'a default that a written undefined takes in the function',
    'return f32(low30(undefined));',
    'p + p',
    'function low30(p: i32 = 1 << 30): i32 {\n  return abs(p + p);\n}',
  ],
  [
    'an abs passed to a function named select',
    'return f32(select(1, abs(k), k == 5));',
    'k',
    'function select(a: i32, b: i32, c: bool): i32 {\n  return c ? a : b;\n}',
  ],
  [
    'a sum behind conditions on two inputs',
    'if (ii > 0) {\n    return 1.;\n  }\n  if (f > 1.) {\n    return f32(abs(k + 0));\n  }\n  return 1.;',
    'k + 0',
  ],
];

const MOST = 2147483648;

const TAKEN: readonly Taken[] = [
  [
    'a default with no minimum that a written undefined takes',
    'return f32(abs(add(ii, undefined)));',
    Math.fround(1073741815),
    ADD,
  ],
  ['a store before the abs', 'k = 5;\n  return f32(abs(k));', 5],
  ['a store in one branch', 'if (ii < 0) {\n    k = ii;\n  }\n  return f32(abs(k));', 9],
  [
    'a store in a loop before the abs of the next turn',
    'let s = 0;\n  for (let i: i32 = 0; i < 2; i++) {\n    if (i > 0) {\n      s += abs(k);\n    }\n    k = 3;\n  }\n  return f32(s);',
    3,
  ],
  [
    'a store in a switch',
    'switch (ii) {\n    case 1: {\n      break;\n    }\n    default: {\n      k = 2;\n    }\n  }\n  return f32(abs(k));',
    2,
  ],
  ['a component store before the abs', `${LET_W}w.x = 4;\n  return f32(abs(w).x);`, 4],
  ['a compound store', 'k += 3;\n  return f32(abs(k));', Math.fround(2147483645)],
  ['a ternary with one other arm', 'return f32(abs(ii > 0 ? k : 7));', 7],
  ['a select with one other arm', 'return f32(abs(select(7, k, ii > 0)));', 7],
  [
    'a select whose mixed components hold no minimum',
    'return f32(abs(select(vec2<i32>(k, 1), vec2<i32>(1, k), vec2<bool>(true, false))).x);',
    1,
  ],
  ['a sum past the minimum', 'return f32(abs(k + 1));', Math.fround(2147483647)],
  ['a sum with a run-time value', 'return f32(abs(k + ii));', Math.fround(2147483639)],
  ['a product that is 0', 'return f32(abs(k * 0));', 0],
  ['a quotient', 'return f32(abs(k / 2));', 1073741824],
  ['a scaled vector', 'return f32(abs(vec2<i32>(k, 1) * 0).x);', 0],
  ['another component', `${W}return f32(abs(w.y));`, 1],
  ['a swizzle of another component', `${W}return f32(abs(w.yy).x);`, 1],
  [
    'an aliased vector with no minimum',
    'const w: V = vec2<i32>(ii, 1);\n  return f32(abs(w).x);',
    9,
    'type V = vec2<i32>;',
  ],
  ['a parameter that no call gives the minimum', 'return f32(g(ii) + g(3));', 12, ABS],
  ['a vector parameter with no minimum', 'return f32(g(vec2<i32>(ii, 1)));', 9, ABS_VEC],
  [
    'a parameter stored before the abs',
    'return f32(g(k));',
    6,
    'function g(p: i32): i32 {\n  p = 6;\n  return abs(p);\n}',
  ],
  [
    'a parameter that a ternary guards',
    'return f32(g(k));',
    MOST,
    'function g(p: i32): i32 {\n  return p == -2147483648 ? 2147483647 : abs(p);\n}',
  ],
  [
    'a parameter that an early return guards',
    'return f32(g(k));',
    7,
    'function g(p: i32): i32 {\n  if (p < -2147483647) {\n    return 7;\n  }\n  return abs(p);\n}',
  ],
  [
    'a parameter that a function guards',
    'return f32(g(k));',
    7,
    'function low(p: i32): bool {\n  return f32(p) < -2147483000.;\n}\nfunction g(p: i32): i32 {\n  if (low(p)) {\n    return 7;\n  }\n  return abs(p);\n}',
  ],
  [
    'a parameter that a logical operator guards',
    'return g(k) ? 1. : 2.;',
    2,
    'function g(p: i32): bool {\n  return p != -2147483648 && abs(p) > 3;\n}',
  ],
  ['another array element', `${A}return f32(abs(a[1]));`, 1],
  [
    'an array element stored before the abs',
    'let a: array<i32, 2> = [k, 1];\n  a[0] = ii;\n  return f32(abs(a[0]));',
    9,
  ],
  [
    'an array element that a function stores',
    'let a: array<i32, 2> = [k, 1];\n  put(a);\n  return f32(abs(a[0]));',
    8,
    'function put(p: array<i32, 2>): void {\n  p[0] = 8;\n}',
  ],
  [
    'an array element stored through a second name',
    'let a: array<i32, 2> = [k, 1];\n  const b = a;\n  b[0] = 8;\n  return f32(abs(a[0]));',
    8,
  ],
  [
    'a parameter that a closure reads after a guard',
    'return f32(g(k));',
    0,
    'function g(p: i32): i32 {\n  const q = (): i32 => abs(p);\n  return p == -2147483648 ? 0 : q();\n}',
  ],
  [
    'a call after a guard held by a bool',
    'const bad: bool = k == -2147483648;\n  if (bad) {\n    return 0.;\n  }\n  return f32(g(k));',
    0,
    ABS,
  ],
  [
    'a call after a guard that a function reads',
    'if (low(k)) {\n    return 0.;\n  }\n  return f32(g(k));',
    0,
    `${LOW}\n${ABS}`,
  ],
  [
    'a sum after a guard that a function reads',
    'const bad = low(k);\n  if (bad) {\n    return 0.;\n  }\n  return f32(abs(k + 0));',
    0,
    LOW,
  ],
  [
    'a call in a switch over the value',
    'switch (k) {\n    case -2147483648: {\n      return 0.;\n    }\n    default: {\n      return f32(g(k));\n    }\n  }',
    0,
    ABS,
  ],
  [
    'a call in an arm that a conversion guards',
    'return f32(k) < -2000000000. ? 0. : f32(g(k));',
    0,
    ABS,
  ],
  [
    'a component stored by a destructuring',
    `${LET_W}[w.x, w.y] = [ii, 1];\n  return f32(abs(w.x));`,
    9,
  ],
  [
    'an f32 result that rounds',
    'return f32(abs(i32(lo()) - 100));',
    Math.fround(2147483620),
    'function lo(): number {\n  return -2147483548;\n}',
  ],
  [
    'an f32 result with no written type that rounds',
    'return f32(abs(i32(b()) - 1));',
    Math.fround(2147483647),
    'function b() {\n  return -2147483647;\n}',
  ],
  [
    'an f32 array element that rounds',
    'const q = [-2147483647, 1];\n  return f32(abs(i32(q[0]) - 1));',
    Math.fround(2147483647),
  ],
  [
    'an f32 ternary that rounds',
    'return f32(abs(i32(ii > 0 ? -2147483647 : -2147483647) - 1));',
    Math.fround(2147483647),
  ],
  [
    'a parameter behind a constant condition that is false',
    'return f32(g(k));',
    5,
    'const LEVEL = 1;\nfunction g(p: i32): i32 {\n  if (LEVEL > 2) {\n    return abs(p);\n  }\n  return 5;\n}',
  ],
  [
    'a parameter behind an f32 constant condition that is false',
    'return f32(g(k));',
    5,
    'const S: f32 = 0.5;\nfunction g(p: i32): i32 {\n  if (S > 1.) {\n    return abs(p);\n  }\n  return 5;\n}',
  ],
  [
    'a parameter in a switch clause that a constant never takes',
    'return f32(g(k));',
    5,
    'const MODE: i32 = 1;\nfunction g(p: i32): i32 {\n  switch (MODE) {\n    case 0: {\n      return abs(p);\n    }\n    default: {\n      return 5;\n    }\n  }\n}',
  ],
  [
    'a parameter behind a literal argument that turns the abs off',
    'return f32(g(k, 0.5));',
    5,
    'function g(p: i32, q: f32): i32 {\n  if (q > 1.) {\n    return abs(p);\n  }\n  return 5;\n}',
  ],
  [
    'a parameter in a loop that has no turn',
    'return f32(g(k));',
    0,
    'function g(p: i32): i32 {\n  let s = 0;\n  for (let i = 0; i < 0; i++) {\n    s += abs(p);\n  }\n  return s;\n}',
  ],
  [
    'a parameter behind a counter that the loop never reaches',
    'return f32(g(k));',
    0,
    'function g(p: i32): i32 {\n  for (let i = 0; i < 2; i++) {\n    if (i == 5) {\n      return abs(p);\n    }\n  }\n  return 0;\n}',
  ],
  [
    'a parameter behind a flag that a function stores in an array',
    'return f32(g(k));',
    0,
    `${LOW}\nfunction mark(o: array<i32, 2>, p: i32): void {\n  if (low(p)) {\n    o[0] = 1;\n  }\n}\nfunction g(p: i32): i32 {\n  const o: array<i32, 2> = [0, 0];\n  mark(o, p);\n  if (o[0] > 0) {\n    return 0;\n  }\n  return abs(p);\n}`,
  ],
  [
    'a parameter behind a counter that a guard moves',
    'return f32(g(k));',
    0,
    `${LOW}\nfunction g(p: i32): i32 {\n  for (let i: i32 = 0; i < 4; i++) {\n    if (low(p)) {\n      i = 9;\n    }\n    if (i < 5) {\n      return abs(p);\n    }\n  }\n  return 0;\n}`,
  ],
  [
    'a parameter that a nested function reads behind its own parameter',
    'return f32(g(k));',
    0,
    `${LOW}\nfunction g(p: i32): i32 {\n  const q = (z: bool): i32 => (z ? 0 : abs(p));\n  return q(low(p));\n}`,
  ],
  [
    'a written minimum behind a guard that a function reads',
    'return f32(g(-2147483648));',
    0,
    `${LOW}\nfunction g(p: i32): i32 {\n  if (low(p)) {\n    return 0;\n  }\n  return abs(p - 0);\n}`,
  ],
  [
    'a parameter in a callback after a guard',
    'return f32(g(k));',
    0,
    'function g(p: i32): i32 {\n  const a: array<i32, 2> = [1, 2];\n  const q = (x: i32): i32 => abs(p) + x;\n  if (p == -2147483648) {\n    return 0;\n  }\n  return a.map(q)[0];\n}',
  ],
  [
    'a parameter behind a mask that the minimum turns to 0',
    'return f32(g(k, f));',
    0,
    'function g(p: i32, x: f32): i32 {\n  const w = p == -2147483648 ? 0 : 1;\n  if (x * f32(w) > 0.5) {\n    return abs(p);\n  }\n  return 0;\n}',
  ],
  [
    'a sum behind two conditions that exclude each other',
    'if (ii < 0) {\n    return 1.;\n  }\n  if (ii < -3) {\n    return f32(abs(k + 0));\n  }\n  return 1.;',
    1,
  ],
  [
    'a parameter that the call and the function guard on one input',
    'return ii < 0 ? f32(g(k, ii)) : 0.;',
    3,
    'function g(p: i32, x: i32): i32 {\n  if (x < 0) {\n    return 3;\n  }\n  return abs(p);\n}',
  ],
];

describe('abs of a proven i32 minimum is refused where one reading of the value proves it (issue 2498)', () => {
  for (const [name, body, subject, helpers] of REFUSED) {
    it(`refuses ${name} in both halves`, () => {
      bothRefuse(program(K + body, helpers), 'TS8003', NO_EDIT(subject));
    });
  }

  for (const [name, body, value, helpers] of TAKEN) {
    it(`takes ${name}, with TypeScript's value at every level`, () => {
      expect(valuesAt(program(K + body, helpers), [-9, 7, 1.5])).toEqual(LEVELS.map(() => value));
    });
  }

  it('keeps the abs of a written i32 that states the minimum, as #154 decides', () => {
    const cases: readonly (readonly [string, string?])[] = [
      ['const m: i32 = -2147483648;\n  const j = m;\n  return f32(abs(j));'],
      ['return f32(g(-2147483648));', ABS],
    ];
    for (const [body, helpers] of cases) {
      expect(valuesAt(program(body, helpers), [-9, 7, 1.5])).toEqual(LEVELS.map(() => -MOST));
    }
  });

  it('refuses the direct abs after a chain of names too long to read', () => {
    const chain = Array.from({ length: 202 }, (_, i) => `let k${i + 1} = k${i};`).join('\n  ');
    bothRefuse(
      program(`${K}let k0 = k;\n  ${chain}\n  let z: i32 = abs(k202);\n  return f32(abs(k8));`),
      'TS8003',
      NO_EDIT('k8'),
    );
  });

  it('reads a chain of 300 stores with one walk of the function', () => {
    const steps = 'k = k + ii;\n  z += abs(k);\n  '.repeat(300);
    bothTake(program(`${K}let z = 0;\n  ${steps}return f32(z);`));
  });
});
