import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const U = '"use typeshade";\n';
const LIB = `${U}export const sin = 1.;\nfunction five(x: f32): f32 { return x * 5.; }\nexport const cos = five;`;
const library = (path: string): string | undefined =>
  path.includes('lib.shade') ? LIB : undefined;
const f = (body: string): string => `export function f(x: f32): f32 { ${body} }`;
const value = (name: string): string => `"${name}" is not a function that can be called here.`;
const hides = (name: string): string =>
  `${value(name)} Give the declaration another name to call the "${name}" that it hides.`;
const refuses = (source: string, sentence: string): unknown =>
  bothRefuse(U + source, 'TS8004', sentence, {
    fileName: '/a.shade.ts',
    compile: { readDocument: library },
  });
const gives = (source: string, x: number, expected: number): void => {
  const { result } = bothTake(U + source, {
    fileName: '/a.shade.ts',
    compile: { readDocument: library },
  });
  expect(result.eval('f', [x])).toBeCloseTo(expected, 5);
};

describe('a call of a name that holds a value', () => {
  it.each(['sin', 'vec3', 'array', 'select', 'min', 'f32', 'textureLoad', 'atomicLoad', 'random'])(
    'refuses a call of a constant named %s, which hides the builtin',
    (name) => {
      refuses(f(`const ${name} = 2.; ${name}(x); return ${name};`), hides(name));
      refuses(`const ${name} = 1.;\n${f(`return ${name}(x);`)}`, hides(name));
    },
  );

  it('refuses a call of a barrier name that holds a value, as a statement', () => {
    refuses(f('const storageBarrier = 2.; storageBarrier(); return x;'), hides('storageBarrier'));
  });

  it.each([
    ['a parameter', 'export function f(sin: f32): f32 { return sin(sin); }'],
    [
      'a loop variable',
      f('let s = 0.; for (let sin = 0; sin < 2; sin++) { s += sin(x); } return s;'),
    ],
    ['a module variable', `let sin = 1.;\n${f('return sin(x);')}`],
    [
      'a constant of a namespace',
      `namespace A { export const sin = 1.; export function g(x: f32): f32 { return sin(x); } }\n${f('return A.g(x);')}`,
    ],
    ['a captured constant', f('const sin = 2.; const g = (a: f32): f32 => sin(a); return g(x);')],
    [
      'a destructured parameter',
      `function q({ sin }: { sin: f32 }): f32 { return sin(1.); }\n${f('return q({ sin: x });')}`,
    ],
    ['a constant with type arguments on the call', f('const sin = 2.; return sin<f32>(x);')],
    ['an imported constant', `import { sin } from "./lib.shade";\n${f('return sin(x);')}`],
  ])('refuses %s', (_what, source) => {
    refuses(source, hides('sin'));
  });

  it('names an imported constant as the file writes it', () => {
    refuses(
      `import { sin as level } from "./lib.shade";\n${f('return level(x);')}`,
      value('level'),
    );
  });

  it.each([
    ['a constant', f('const z = sin(x); const sin = 2.; return z;')],
    ['a module constant', `const z = sin(2.);\nconst sin = 2.;\n${f('return z + x;')}`],
  ])('says it once for a call above the declaration of %s', (_what, source) => {
    refuses(source, hides('sin'));
  });

  it('refuses a name that hides no function, with no remedy', () => {
    refuses(f('const foo = 2.; return foo(x);'), value('foo'));
  });

  it.each([
    ['a function', 'function five(x: f32): f32 { return x * 5.; }'],
    ['a generic function', 'function five<T extends f32>(x: T): f32 { return x * 5.; }'],
  ])('does not call %s of the file that a constant or a parameter hides', (_what, declared) => {
    refuses(`${declared}\n${f('const five = 2.; return five(x);')}`, hides('five'));
    refuses(
      `${declared}\nfunction q(five: f32): f32 { return five(five); }\n${f('return q(x);')}`,
      hides('five'),
    );
  });
});

describe('a function that the compiler cannot call through its name yet', () => {
  const five = 'function five(x: f32): f32 { return x * 5.; }';

  it('is refused with no claim that the name holds a number, and the builtin does not run', () => {
    refuses(`${five}\nconst { five: sin } = { five };\n${f('return sin(x);')}`, hides('sin'));
  });
});

describe('a call that still finds its function', () => {
  const five = 'function five(x: f32): f32 { return x * 5.; }';
  it.each([
    [
      'a parameter that holds a function',
      `${five}\nfunction ap(sin: (a: f32) => f32, x: f32): f32 { return sin(x); }\n${f('return ap(five, x);')}`,
    ],
    [
      'a constant that holds a function of the file',
      `${five}\nconst sin = five;\n${f('return sin(x);')}`,
    ],
    [
      'a local constant that holds a function of the file',
      `${five}\n${f('const sin = five; return sin(x);')}`,
    ],
    [
      'a constant with a function type',
      f('const sin: (a: f32) => f32 = (a) => a * 5.; return sin(x);'),
    ],
    ['an arrow function', f('const sin = (a: f32): f32 => a * 5.; return sin(x);')],
    [
      'a function that a call returns',
      `function mk(): (a: f32) => f32 { return (a) => a * 5.; }\n${f('const sin = mk(); return sin(x);')}`,
    ],
    [
      'a destructured parameter that holds a function',
      `function q({ sin }: { sin: (a: f32) => f32 }): f32 { return sin(2.); }\n${f('return q({ sin: (a) => a * 5. });')}`,
    ],
    [
      'an imported constant that holds a function',
      `import { cos } from "./lib.shade";\n${f('return cos(x);')}`,
    ],
    [
      'a function of the file beside a constant of another scope',
      `${five}\n${f('let y = 0.; { const five = 2.; y = five; } return five(x) + y - 2.;')}`,
    ],
  ])('takes %s', (_what, source) => {
    gives(source, 2, 10);
  });

  it('takes the builtin where the constant is in another scope, and through Math', () => {
    gives(f('const y = sin(x); { const sin = 2.; return y + sin; }'), 0, 2);
    gives(f('const sin = 2.; return Math.sin(x) + sin;'), 0, 2);
  });

  it('takes a name bound to a function of Math', () => {
    gives(`const { cos: sin } = Math;\n${f('return sin(x);')}`, 0, 1);
    gives(`const { sin } = Math;\n${f('return sin(x);')}`, 0, 0);
  });
});
