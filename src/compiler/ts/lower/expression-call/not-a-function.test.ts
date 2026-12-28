import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const U = '"use typeshade";\n';
const library = (path: string): string | undefined =>
  path.includes('lib.shade')
    ? `${U}namespace cos { export const k = 1.; }\nexport function two(x: f32): f32 { return x * 2.; }`
    : undefined;
const callOf = (name: string): string => `export function f(x: f32): f32 { ${name}(x); return x; }`;
const refuses = (source: string, sentence: string): unknown =>
  bothRefuse(source, 'TS8004', sentence);
const isClass = (name: string): string =>
  `"${name}" is a class, not a value. Build one with "new ${name}(...)".`;

describe('a call of a declaration that is no function', () => {
  it.each(['Foo', 'vec3', 'array', 'sin', 'select', 'atomicAdd', 'workgroupBarrier'])(
    'refuses the call of a class %s, once in each half',
    (name) => {
      refuses(`${U}class ${name} { q: f32 = 1.; }\n${callOf(name)}`, isClass(name));
    },
  );

  it.each(['Foo', 'vec3', 'f32', 'sin'])('refuses the call of an enum %s', (name) => {
    refuses(
      `${U}enum ${name} { A }\n${callOf(name)}`,
      `"${name}" is an enum, whose values are its members: ${name}.A.`,
    );
  });

  it.each(['Foo', 'vec3', 'f32', 'sin'])('refuses the call of a namespace %s', (name) => {
    refuses(
      `${U}namespace ${name} { export const k = 2.; }\n${callOf(name)}`,
      `"${name}" is a namespace, not a value: its values are its members, ${name}.k.`,
    );
  });

  it('refuses the call of an abstract class, of a class of statics, and of a type', () => {
    refuses(
      `${U}abstract class sin { q: f32 = 1.; }\n${callOf('sin')}`,
      '"sin" is an abstract class, not a value. Build a class that extends it.',
    );
    refuses(
      `${U}class sin { static k: f32 = 2.; }\n${callOf('sin')}`,
      '"sin" is a class of static members, not a value: its values are its members, sin.k.',
    );
    refuses(`${U}interface Foo { q: f32 }\n${callOf('Foo')}`, '"Foo" is a type, not a value.');
  });

  it('refuses the call inside the class itself and at module scope', () => {
    refuses(
      `${U}export class sin { q: f32 = 1.; m(x: f32): f32 { return sin(x); } }`,
      isClass('sin'),
    );
    refuses(
      `${U}class Foo { q: f32 = 1.; }\nexport const a: f32 = Foo(1.);`,
      '"Foo" is a class, not a value.',
    );
  });

  it('refuses the call in a file that imports and does not export', () => {
    bothRefuse(
      `${U}import { two } from './lib.shade';\nnamespace sin { export const k = 3.; }\nfunction f(x: f32): f32 { return two(sin(x)); }`,
      'TS8004',
      '"sin" is a namespace, not a value: its values are its members, sin.k.',
      { fileName: '/a.shade.ts', compile: { readDocument: library } },
    );
  });

  it('refuses the call where a namespace that is not exported hides the function', () => {
    refuses(
      `${U}namespace A { export function g(x: f32): f32 { return x * 5.; } }\nnamespace A { namespace g { export const k = 1.; } export function h(x: f32): f32 { return g(x); } }\nexport function f(x: f32): f32 { return A.h(x); }`,
      '"g" is a namespace, not a value: its values are its members, g.k.',
    );
  });

  it('says it once for a call with type arguments', () => {
    refuses(
      `${U}enum vec2 { A }\nexport function f(x: f32): f32 { return vec2<f32>(x, x).x; }`,
      '"vec2" is an enum, whose values are its members: vec2.A.',
    );
  });

  it.each([
    ['discard', 'discard();', '"discard" is a statement, not a function.'],
    ['isNaN', 'isNaN(x);', '"isNaN" is an ECMAScript number predicate, not a shader function.'],
  ])('keeps the remedy of %s beside a type of that name', (name, call, start) => {
    const { compiler, editor } = bothHalves(
      `${U}export interface ${name} { q: f32 }\nexport function f(x: f32): f32 { ${call} return x; }`,
    );
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith(`typeshade TS8004: ${start}`);
    expect(editor).toEqual(compiler);
  });

  it('still reports a mistake in an argument', () => {
    const { compiler, editor } = bothHalves(
      `${U}class sin { q: f32 = 1.; }\nexport function f(): f32 { return sin(zz); }`,
    );
    expect(compiler).toEqual([
      `typeshade TS8004: ${isClass('sin')}`,
      'typeshade TS8022: Unknown identifier "zz".',
    ]);
    expect(editor).toEqual(compiler);
  });
});

describe('a call that a declaration of the same name does not hide', () => {
  it.each([
    ['an interface vec3', 'interface vec3 { q: f32 }', 'vec3(x).y', 2],
    ['an alias sin', 'type sin = f32;', 'sin(x - x) + x', 2],
    [
      'a function with a namespace',
      'function sin(x: f32): f32 { return x * 2.; }\nnamespace sin { export const k = 3.; }',
      'sin(x) + sin.k',
      7,
    ],
    [
      'a generic function with a namespace',
      'function g<T>(x: T): T { return x; }\nnamespace g { export const k = 3.; }',
      'g(x) + g.k',
      5,
    ],
    ['Math beside a class', 'class sin { q: f32 = 1.; }', 'Math.sin(x - x) + new sin().q', 1],
    ['an operator beside a class', 'class pow { q: f32 = 1.; }', 'x ** 2.', 4],
  ])('takes %s', (_, declared, value, expected) => {
    const { result } = bothTake(
      `${U}export const z = 1.;\n${declared}\nexport function f(x: f32): f32 { return ${value}; }`,
    );
    expect(result.eval('f', [2])).toBeCloseTo(expected, 5);
  });

  it.each([
    ['sin', 'sin(x - x) + sin.k', 3],
    ['vec3', 'vec3(x).y + vec3.k', 5],
  ])('takes %s in a file that shares the scope of the library', (name, value, expected) => {
    const { result } = bothTake(
      `${U}namespace ${name} { export const k = 3.; }\nfunction f(x: f32): f32 { return ${value}; }`,
    );
    expect(result.eval('f', [2])).toBeCloseTo(expected, 5);
  });

  it('takes a builtin that a private namespace of another file names', () => {
    const { result } = bothTake(
      `${U}import { two } from './lib.shade';\nexport function f(x: f32): f32 { return two(cos(x - x)); }`,
      { fileName: '/a.shade.ts', compile: { readDocument: library } },
    );
    expect(result.eval('f', [2])).toBeCloseTo(2, 5);
  });

  it.each([
    ['g', 'function g(x: f32)', 'export namespace g { export const k = 1.; }', 11],
    ['g', 'function g<T extends f32>(x: T)', 'export namespace g { export const k = 1.; }', 11],
    ['sin', 'function sin(x: f32)', 'export namespace sin { export const k = 1.; }', 11],
  ])(
    'takes a function %s that another block of its namespace declares',
    (name, fn, ns, expected) => {
      const { result } = bothTake(
        `${U}namespace A { export ${fn}: f32 { return x * 5.; } }\nnamespace A { ${ns} export function h(x: f32): f32 { return ${name}(x) + ${name}.k; } }\nexport function f(x: f32): f32 { return A.h(x); }`,
      );
      expect(result.eval('f', [2])).toBeCloseTo(expected, 5);
    },
  );

  it('takes the call inside the namespace that merges with the function', () => {
    const { result } = bothTake(
      `${U}namespace A { export function g(x: f32): f32 { return x * 5.; } }\nnamespace A { export namespace g { export function h(x: f32): f32 { return g(x); } } }\nexport function f(x: f32): f32 { return A.g.h(x); }`,
    );
    expect(result.eval('f', [2])).toBeCloseTo(10, 5);
  });

  it('takes a parameter that holds a function', () => {
    bothTake(
      `${U}class sin { q: f32 = 1.; }\nfunction g(sin: (x: f32) => f32): f32 { return sin(1.); }\nexport function f(x: f32): f32 { return g((y) => y * x); }`,
    );
  });
});
