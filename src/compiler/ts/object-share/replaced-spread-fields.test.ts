import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const DECLARED = `"use typeshade";
interface C { r: f32; g: f32 }
interface O { k: f32; c: C }
interface T { k: f32; c: C; d: C }
interface D { k: f32; o: O }
const base: O = { k: 2., c: { r: 1., g: 2. } };
let m: O = { k: 2., c: { r: 1., g: 2. } };
let two: T = { k: 2., c: { r: 1., g: 2. }, d: { r: 3., g: 4. } };
let deep: D = { k: 1., o: { k: 2., c: { r: 1., g: 2. } } };
function make(): C { return { r: 7., g: 8. }; }
function writes(): void { m.c.r += 4.; two.d.r += 4.; deep.o.c.r += 4.; }
`;
const RESET =
  'm = { k: 2., c: { r: 1., g: 2. } }; two = { k: 2., c: { r: 1., g: 2. }, d: { r: 3., g: 4. } }; ' +
  'deep = { k: 1., o: { k: 2., c: { r: 1., g: 2. } } };';
const LEFT = 'm.c.r + two.c.r * 0.5 + two.d.r * 0.25 + deep.o.c.r * 0.125';

const program = (declared: string, body: string): string =>
  `${DECLARED}${declared}\nexport function f(x: f32): f32 { ${RESET} ${body} return r * 100. + ${LEFT}; }\n`;

const USES: readonly (readonly [string, (type: string, value: string, part: string) => string])[] =
  [
    [
      'a default that the function writes',
      (type, value, part) =>
        program(
          `function d(o: ${type} = ${value}): f32 { o.${part} += 10.; return o.${part}; }`,
          'const r = d() + d();',
        ),
    ],
    [
      'a default, and a write of the spread object',
      (type, value, part) =>
        program(
          `function d(o: ${type} = ${value}): f32 { writes(); return o.${part} + o.k; }`,
          'const r = d();',
        ),
    ],
    [
      'an argument',
      (type, value, part) =>
        program(
          `function d(o: ${type}): f32 { o.${part} += 10.; return o.${part}; }`,
          `const r = d(${value});`,
        ),
    ],
    [
      'a local',
      (type, value, part) =>
        program(
          '',
          `let o: ${type} = ${value}; writes(); o.${part} += 10.; const r = o.${part} + o.k;`,
        ),
    ],
  ];

const ONE_OBJECT = [
  ['a literal', 'O', '{ ...base, c: { r: 5., g: 6. } }', 'c.r'],
  ['a copy of the field', 'O', '{ ...m, c: structuredClone(m.c) }', 'c.r'],
  ['a copy of the field of a const', 'O', '{ ...base, c: structuredClone(base.c) }', 'c.r'],
  ['a spread of the field', 'O', '{ ...m, c: { ...m.c, g: 9. } }', 'c.r'],
  ['a call that makes one', 'O', '{ ...m, c: make() }', 'c.r'],
  ['each of two fields', 'T', '{ ...two, c: make(), d: { r: 5., g: 6. } }', 'd.r'],
  ['the fields of two spreads', 'T', '{ ...two, ...m, c: make(), d: { r: 5., g: 6. } }', 'd.r'],
  ['a spread inside', 'D', '{ ...deep, o: { ...deep.o, c: { r: 5., g: 6. } } }', 'o.c.r'],
] as const;

const SHARED = [
  ['no object field', 'O', '{ ...m, k: 3. }', 'c.r', 'm'],
  ['one of two object fields', 'T', '{ ...two, c: { r: 5., g: 6. } }', 'd.r', 'two'],
  ['the field with the same object', 'O', '{ ...m, c: m.c }', 'c.r', 'm.c'],
  ['the outer field only', 'D', '{ ...deep, o: { ...deep.o } }', 'o.c.r', 'deep.o'],
  ['a field of the first spread only', 'T', '{ ...two, ...m, c: { r: 5., g: 6. } }', 'd.r', 'two'],
] as const;

describe.each(USES)(
  'a spread whose object fields are written again is a new object: %s',
  (_, of) => {
    it.each(ONE_OBJECT)('%s', (_, type, value, part) => {
      const source = of(type, value, part);
      takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
    });
  },
);

describe.each(USES)('a spread that keeps an object is a second place for it: %s', (_, of) => {
  it.each(SHARED)('%s', (_, type, value, part, held) => {
    const halves = bothHalves(of(type, value, part));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toStartWith(`typeshade TS8099: "${held}" already has a name`);
    expect(halves.editor).toEqual(halves.compiler);
  });
});
