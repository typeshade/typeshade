import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const U = '"use typeshade";\n';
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

  it('takes a parameter that holds a function', () => {
    bothTake(
      `${U}class sin { q: f32 = 1.; }\nfunction g(sin: (x: f32) => f32): f32 { return sin(1.); }\nexport function f(x: f32): f32 { return g((y) => y * x); }`,
    );
  });
});
