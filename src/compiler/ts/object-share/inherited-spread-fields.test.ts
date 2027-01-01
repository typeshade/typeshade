import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import {
  engineRuns,
  takesAsTypeScript,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const DECLARED = `"use typeshade";
interface C { r: f32; g: f32 }
interface D { y: f32 }
interface O { k: f32; c: C }
interface R { k: f32; c: C; d: D; e: f32 }
`;
const LITERAL = '{ k: 2., c: { r: 1., g: 2. }, d: { y: 3. }, e: 4. }';
const OF_CLASSES = 'd: D = { y: 3. }; e: f32 = 4.;';
const C_FIELD = 'k: f32 = 2.; c: C = { r: 1., g: 2. };';
const MIXIN =
  'type Ctor = new (...args: any[]) => {};\n' +
  'function Mixed<T extends Ctor>(B: T) { return class extends B { c: C = { r: 1., g: 2. }; }; }\n' +
  'class A { k: f32 = 2.; }\n';

const HOLDERS = [
  ['a base', 'interface E extends O { d: D; e: f32 }', LITERAL],
  ['two levels', 'interface M extends O { e: f32 }\ninterface E extends M { d: D }', LITERAL],
  [
    'three levels',
    'interface M extends O { e: f32 }\ninterface N extends M {}\ninterface E extends N { d: D }',
    LITERAL,
  ],
  ['two parents', 'interface P { d: D }\ninterface E extends P, O { e: f32 }', LITERAL],
  ['an empty interface', 'interface E extends R {}', LITERAL],
  [
    'a base written below',
    'interface E extends Z { d: D; e: f32 }\ninterface Z extends O {}',
    LITERAL,
  ],
  [
    'a base that is an alias',
    'type A = { k: f32; c: C };\ninterface E extends A { d: D; e: f32 }',
    LITERAL,
  ],
  ['an alias', 'interface A extends O { d: D; e: f32 }\ntype E = A;', LITERAL],
  ['a class', `class A { ${C_FIELD} }\nclass E extends A { ${OF_CLASSES} }`, 'new E()'],
  [
    'two classes',
    `class A { ${C_FIELD} }\nclass B extends A {}\nclass E extends B { ${OF_CLASSES} }`,
    'new E()',
  ],
  [
    'an abstract class',
    `abstract class A { ${C_FIELD} }\nclass E extends A { ${OF_CLASSES} }`,
    'new E()',
  ],
  [
    'a generic class',
    `class A<T> { k: f32 = 2.; constructor(public c: T) {} }\nclass E extends A<C> { ${OF_CLASSES} }`,
    'new E({ r: 1., g: 2. })',
  ],
  ['a mixin', `${MIXIN}class E extends Mixed(A) { ${OF_CLASSES} }`, 'new E()'],
  [
    'a parameter of the constructor',
    `class E { k: f32 = 2.; ${OF_CLASSES} constructor(public c: C) {} }`,
    'new E({ r: 1., g: 2. })',
  ],
  [
    'a parameter of the constructor of the base',
    `class A { constructor(readonly c: C) {} }\nclass E extends A { k: f32 = 2.; ${OF_CLASSES} }`,
    'new E({ r: 1., g: 2. })',
  ],
] as const;

const USES: readonly (readonly [
  string,
  (declared: string, made: string, value: string) => string,
])[] = [
  [
    'a local',
    (declared, made, value) =>
      `${declared}\nexport function f(x: f32): f32 {\n  const a: E = ${made}; const o: R = ${value};\n` +
      '  a.c.g += 5.; a.d.y += 1.; return o.c.g + o.d.y * 64. + o.e * 4096.;\n}\n',
  ],
  [
    'an argument',
    (declared, made, value) =>
      `${declared}\nfunction d(o: R): f32 { o.c.g += 1.; o.d.y += 1.; return o.c.g + o.e; }\n` +
      `export function f(x: f32): f32 {\n  const a: E = ${made}; const r = d(${value});\n` +
      '  return r + a.c.g * 64. + a.d.y * 4096.;\n}\n',
  ],
  [
    'a result',
    (declared, made, value) =>
      `${declared}\nfunction of(a: E): R { return ${value}; }\n` +
      `export function f(x: f32): f32 {\n  const a: E = ${made}; const o = of(a);\n` +
      '  a.c.g += 5.; a.d.y += 1.; return o.c.g + o.d.y * 64. + o.e * 4096.;\n}\n',
  ],
];

const refusal = (source: string, options?: Parameters<typeof bothHalves>[1]): void => {
  const halves = bothHalves(source, options);
  expect(halves.compiler).toHaveLength(1);
  expect(halves.compiler[0]).toStartWith('typeshade TS8099: "a" ');
  expect(halves.compiler[0]).toContain('second place');
  expect(halves.editor).toEqual(halves.compiler);
};

describe.each(USES)('a spread shares an object field that the type inherits: %s', (_, of) => {
  it.each(HOLDERS)('%s', (_, declared, made) => {
    for (const value of ['{ ...a }', '{ ...a, e: 9. }', '{ ...a, d: { y: 9. } }'])
      refusal(of(DECLARED + declared, made, value));
  });
});

describe.each(USES)('with each object field written again it is a new object: %s', (_, of) => {
  it.each(HOLDERS)('%s', (_, declared, made) => {
    const source = of(DECLARED + declared, made, '{ ...a, c: { r: 5., g: 6. }, d: { y: 9. } }');
    takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
  });
});

describe('a default whose spread keeps an inherited object', () => {
  const source = (value: string): string =>
    `${DECLARED}interface E extends O { d: D }\n` +
    'const a: E = { k: 2., c: { r: 1., g: 2. }, d: { y: 3. } };\n' +
    `function d(o: E = ${value}): f32 { o.c.g += 1.; return o.c.g; }\n` +
    'export function f(x: f32): f32 { return d() + d() * 10.; }\n';

  it.each(['{ ...a, d: { y: 9. } }', '{ ...a, k: 9. }'])('%s is refused', (value) => {
    expect(typescriptValue(source(value), 'f', [1])).toBe(43);
    refusal(source(value));
  });

  it('is taken with both objects written', () => {
    takesAsTypeScript(source('{ ...a, c: { r: 5., g: 2. }, d: { y: 9. } }'), 'f', [1], 33);
  });
});

describe('fields that hold no object, or that a spread does not copy', () => {
  it.each([
    [
      'numbers',
      'interface A { k: f32; m: f32 }\ninterface E extends A { e: f32 }',
      '{ k: 2., m: 5., e: 4. }',
    ],
    [
      'numbers of an alias',
      'interface A { k: f32; m: f32; e: f32 }\ntype E = A;',
      '{ k: 2., m: 5., e: 4. }',
    ],
    [
      'values without a type',
      'class A { k = 2.; m = 5.; }\nclass E extends A { e = 4.; }',
      'new E()',
    ],
    [
      'a static object',
      'class A { static z: C = { r: 1., g: 1. }; k: f32 = 2.; m: f32 = 5.; }\nclass E extends A { e: f32 = 4.; }',
      'new E()',
    ],
    [
      'a getter of an object',
      'class A { k: f32 = 2.; m: f32 = 5.; get z(): C { return { r: 1., g: 1. }; } }\nclass E extends A { e: f32 = 4.; }',
      'new E()',
    ],
  ])('%s', (_, declared, made) => {
    const source =
      `${DECLARED}interface N { k: f32; m: f32; e: f32 }\n${declared}\n` +
      `export function f(x: f32): f32 {\n  const a: E = ${made}; const o: N = { ...a, e: 9. };\n` +
      '  a.k += 5.; o.m += 1.; return o.k + o.m * 64. + o.e * 4096. + a.m;\n}\n';
    takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
  });
});

describe('a type of another file', () => {
  const LIB =
    '"use typeshade";\nexport interface C { r: f32; g: f32 }\nexport interface O { k: f32; c: C }\n' +
    'export interface N { k: f32; g: f32 }\n';
  const options = { compile: { readDocument: (): string => LIB } };
  const source = (base: string, made: string, value: string): string =>
    `"use typeshade";\nimport { C, O, N } from './lib.shade.js';\n` +
    `interface E extends ${base} { e: f32 }\nexport function f(x: f32): f32 {\n` +
    `  const a: E = ${made}; const o: E = ${value};\n  o.k += 1.; return o.k + o.e * 64. + a.k;\n}\n`;

  it('is refused for its object field', () => {
    refusal(source('O', '{ k: 2., c: { r: 1., g: 2. }, e: 4. }', '{ ...a, e: 9. }'), options);
  });

  it.each([
    ['its numbers', 'N', '{ k: 2., g: 2., e: 4. }', '{ ...a, e: 9. }'],
    [
      'its object field written again',
      'O',
      '{ k: 2., c: { r: 1., g: 2. }, e: 4. }',
      '{ ...a, c: { r: 5., g: 6. }, e: 9. }',
    ],
  ])('is taken with %s', (_, base, made, value) => {
    const { module } = bothTake(source(base, made, value), options).result;
    for (const { value: got } of engineRuns(module!, 'f', [1])) expect(got).toBe(581);
  });
});
