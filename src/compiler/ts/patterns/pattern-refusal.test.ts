// Verifies: Rule 6.3, Rule 12.5, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';

const inModule = (top: string): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { return x; }\n`;
const inFunction = (decl: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${decl} return x; }\n`;

const DEFAULT =
  'A default in a pattern has no shader form: every field of a struct is present, so there is ' +
  'nothing for it to stand in for.';
const REST =
  'A rest element has no shader form: a struct is exactly its fields, so there is no remainder ' +
  'to name. Read the fields you need.';
const ANNOTATION =
  'A destructuring declaration takes no type annotation; each name takes the type of the field ' +
  'it reads.';
const NOT_A_LIST =
  'An array pattern needs a fixed-length array. Read a vector by component, e.g. const x = v.x.';
const positions = (taken: number, held: number): string =>
  `An array pattern takes ${String(taken)} positions, but its source has ${String(held)} ` +
  'elements. Omitted positions also count.';
const unread = (key: string): string =>
  `The pattern does not take the field "${key}" of this object, and TypeScript refuses a field ` +
  'that nothing can read. Take it, or remove it from the object.';
const early = (name: string): string =>
  `"${name}" is read before its declaration. Declare it above this line.`;

describe('a pattern that stays refused, in a module and in a function (issue #3337)', () => {
  it.each([
    ['a default', 'const { a = 1. } = { a: 2. };', 'TS8099', DEFAULT],
    ['a rest element', 'const { a, ...r } = { a: 2., k: 3. };', 'TS8099', REST],
    ['a type annotation', 'const { a }: { a: f32 } = { a: 2. };', 'TS8099', ANNOTATION],
    [
      'a default of a list',
      'const [a = 1.] = [2.];',
      'TS8099',
      'An array binding default is not supported: every element of a fixed-length array is present.',
    ],
    [
      'a rest element of a list',
      'const [a, ...r] = [2., 3.];',
      'TS8099',
      'An array binding rest is not supported. Read the elements you need by index.',
    ],
    [
      'a key in brackets',
      'const { ["a"]: a } = { a: 2. };',
      'TS8099',
      'A field is named by a plain identifier here; a computed name would choose a field at run ' +
        'time, which no shader type does.',
    ],
    [
      'a field that the literal has not',
      'const { a, q } = { a: 2. };',
      'TS8022',
      '"{ a: 2. }" has no field "q".',
    ],
    [
      'a field that the nested literal has not',
      'const { p: { q: a } } = { p: { z: 2. } };',
      'TS8022',
      '"{ z: 2. }" has no field "q".',
    ],
    ['a field that nothing takes', 'const { a } = { a: 2., b: 3. };', 'TS8022', unread('b')],
    ['a list that is too short', 'const [a, b, c] = [1., 2.];', 'TS8019', positions(3, 2)],
    ['a vector as a list', 'const [a, b] = vec2(1., 2.);', 'TS8099', NOT_A_LIST],
    ['a name that the pattern binds', 'const { a, b } = { a: 2., b: a };', 'TS8022', early('a')],
  ])('refuses %s once', (_, decl, code, sentence) => {
    bothRefuse(inModule(decl), code, sentence);
    bothRefuse(inFunction(decl), code, sentence);
  });

  it('refuses a list that holds a function and is too short', () => {
    const top = 'function h(a: f32): f32 { return a; }';
    bothRefuse(inFunction('const [g, a, c] = [h, 2.];', top), 'TS8019', positions(3, 2));
  });

  it.each([
    [
      'a namespace',
      'namespace N { export const b = 2.; }',
      'N',
      '"N" is a namespace, not a value: its values are its members, N.b.',
      '"N" is a namespace, not a value: its values are its members, N.b.',
    ],
    [
      'the statics of a class',
      'class C { static b = 2.; }',
      'C',
      '"C" is a class of static members, not a value: its values are its members, C.b.',
      '"C" has no static field "a".',
    ],
  ])(
    'says for a member that %s has not what the read by hand says',
    (_, top, name, sentence, inside) => {
      bothRefuse(inModule(`${top}\nconst { a } = ${name};`), 'TS8022', sentence);
      bothRefuse(inModule(`${top}\nconst a = ${name}.a;`), 'TS8022', sentence);
      bothRefuse(inFunction(`const { a } = ${name};`, top), 'TS8022', inside);
      bothRefuse(inFunction(`const a = ${name}.a;`, top), 'TS8022', inside);
    },
  );
});

describe('a module pattern whose source has no constant value (issue #3337)', () => {
  it('refuses a let', () => {
    bothRefuse(
      inModule('let { a } = { a: 2. };'),
      'TS8033',
      'A module variable is one name with one type, let name: T = init; "{ a }" has no shader form.',
    );
  });

  it('refuses a named list that is too short', () => {
    bothRefuse(inModule('const xs = [1., 2.];\nconst [a, b, c] = xs;'), 'TS8019', positions(3, 2));
  });

  it('refuses a call of a declared function under the name or the pattern that takes it', () => {
    const top = 'function v(): vec2 { return vec2(1., 2.); }\n';
    const why = (name: string): string =>
      `Module const "${name}" must be constant, and "v()" calls a function this file declares. ` +
      'A module constant is folded before any function exists, so build the value inside the ' +
      'function that reads it.';
    bothRefuse(inModule(`${top}const { x: a } = v();`), 'TS8003', why('a'));
    bothRefuse(inModule(`${top}const { x: a, y } = v();`), 'TS8003', why('{ x: a, y }'));
    bothRefuse(inModule(`${top}const p = v();`), 'TS8003', why('p'));
  });

  it('refuses a getter, as the read by hand', () => {
    const top = 'class C { static get a(): f32 { return 2.; } }\n';
    const why =
      '"C.a" is a getter, and a module constant has its value before any function runs. Read "C.a" ' +
      'inside the function that uses it.';
    bothRefuse(inModule(`${top}const { a } = C;`), 'TS8035', why);
    bothRefuse(inModule(`${top}const a = C.a;`), 'TS8035', why);
  });

  it.each([
    ['a method', 'const { h } = { h(a: f32): f32 { return a; } };'],
    ['a spread', 'interface U { a: f32 }\nconst u: U = { a: 1. };\nconst { a } = { ...u };'],
  ])('refuses an object literal with %s', (_, decl) => {
    bothRefuse(
      inModule(decl),
      'TS8014',
      'A module pattern takes an object literal of plain fields, { name: value }. Write each ' +
        'field by its name.',
    );
  });
});

describe('a refused pattern of a function with a second mistake in its source (issue #3337)', () => {
  const saysBoth = (body: string, ...said: string[]): void => {
    const source =
      '"use typeshade";\nfunction h(a: f32): f32 { return a * 5.; }\n' +
      `export function f(x: f32): f32 { ${body} return x; }\n`;
    const { compiler, editor } = bothHalves(source);
    expect(editor).toEqual(compiler);
    expect(compiler).toHaveLength(said.length);
    for (const text of said) expect(compiler.some((d) => d.includes(text))).toBe(true);
  };

  it('says the mistakes of the values too', () => {
    saysBoth(
      'const { z } = { a: x + u32(1), b: true + 1. };',
      'has no field "z"',
      'cannot + f32 and u32',
      'cannot + bool and f32',
    );
    saysBoth(
      'const { a } = { a: vec2(1.) + vec3(1.), c: 1. };',
      'does not take the field "c"',
      'cannot + vec2 and vec3',
    );
  });

  it('says nothing of a function or a list that a pattern can take', () => {
    saysBoth('const { z } = { a: h, b: (c: f32): f32 => c };', 'has no field "z"');
    saysBoth('const { z } = { a: [1., vec2(1.)] };', 'has no field "z"');
  });
});

describe('a refused module pattern that names a function (issue #3337)', () => {
  it.each([
    ['const { h = k } = { h: k };', ['h(x)', 'ap(h, x)'], 'TS8099', DEFAULT],
    ['const { ...h } = { a: k };', ['h(x)'], 'TS8099', REST],
    ['const { h } = { a: k };', ['h(x)', 'ap(h, x)'], 'TS8022', '"{ a: k }" has no field "h".'],
  ])('says why, and nothing at the call: %s', (pattern, uses, code, why) => {
    const top = `function k(a: f32): f32 { return a * 7.; }\n${pattern}`;
    for (const use of uses) {
      const source =
        `"use typeshade";\n${top}\nfunction ap(g: (a: f32) => f32, a: f32): f32 { return g(a); }\n` +
        `export function f(x: f32): f32 { return ${use}; }\n`;
      bothRefuse(source, code, why);
    }
  });
});
