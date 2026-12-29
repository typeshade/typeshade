// Verifies: Rule 8.18, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';

const APPLY = 'function ap(k: (a: f32) => f32, x: f32): f32 { return k(x); }\n';
const UNUSED = 'static m<T>(a: f32): f32 { return a * 5.; }';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}export function f(x: f32): f32 { ${body} }\n`;

const linked = (library: string) => ({
  fileName: '/a.shade.ts',
  compile: {
    readDocument: (path: string): string | undefined =>
      path.includes('m.shade') ? `"use typeshade";\n${library}` : undefined,
  },
});

function gives(source: string, expected: number, options = {}): void {
  expect(bothTake(source, options).result.eval('f', [2])).toBe(expected);
}

function refusesOnce(source: string, compiler: RegExp, editor = compiler): void {
  const halves = bothHalves(source);
  expect(halves.compiler).toHaveLength(1);
  expect(halves.compiler[0]).toMatch(compiler);
  expect(halves.editor.some((line) => editor.test(line))).toBe(true);
}

const HOLDERS: readonly (readonly [string, string, string])[] = [
  ['the class itself', `class C { ${UNUSED} }\n`, 'C.m'],
  ['a class that inherits it', `class B { ${UNUSED} }\nclass C extends B {}\n`, 'C.m'],
  ['a static field', `class B { ${UNUSED} }\nclass C { static k = B.m; }\n`, 'C.k'],
];

describe.each(HOLDERS)(
  'a static method whose type parameter nothing uses, read through %s (issue #3339)',
  (_, top, name) => {
    it.each([
      ['a const of the module', `const g = ${name};\n`, 'let s = 1.; s += g(x); return s;', 11],
      ['a call in a return', `const g = ${name};\n`, 'return g(x);', 10],
      ['a local const', '', `const g = ${name}; let s = 1.; s += g(x); return s;`, 11],
      ['a typed const', `const g: (a: f32) => f32 = ${name};\n`, 'return g(x);', 10],
      ['a function that is handed over', `${APPLY}const g = ${name};\n`, 'return ap(g, x);', 10],
      [
        'an array method',
        `const g = ${name};\n`,
        'const a: array<f32, 2> = [x, 1.]; const b: array<f32, 2> = a.map(g); return b[0];',
        10,
      ],
      ['the name itself', '', `let s = 1.; s += ${name}(x); return s;`, 11],
    ])('is called through %s', (_place, more, body, expected) => {
      gives(file(top + more, body), expected);
    });

    it('is refused with a wrong number of arguments', () => {
      refusesOnce(
        file(`${top}const g = ${name};\n`, 'return g();'),
        /TS8019: "g" expects 1 argument\(s\), got 0/,
      );
    });
  },
);

describe('a type parameter that a generic function uses in one place (issue #3339)', () => {
  it('of an imported class with an unused type parameter', () => {
    gives(
      file(
        "import { C } from './m.shade.js';\nconst g = C.m;\n",
        'let s = 1.; s += g(x); return s;',
      ),
      11,
      linked(`export class C { ${UNUSED} }\n`),
    );
  });

  const BODIES: readonly (readonly [string, string])[] = [
    ['nowhere', '<T>(a: f32): f32'],
    ['only in the return type', '<T extends f32>(a: f32): T'],
  ];
  it.each(BODIES)('%s: the call through the alias writes the type argument', (_, signature) => {
    const body = signature.endsWith('T') ? '{ return (a * 5.) as T; }' : '{ return a * 5.; }';
    const arrow = signature.endsWith('T') ? '(a * 5.) as T' : 'a * 5.';
    for (const [top, name] of [
      [`function m${signature} ${body}\n`, 'm'],
      [`const m = ${signature} => ${arrow};\n`, 'm'],
    ] as const) {
      gives(file(`${top}const g = ${name};\n`, 'let s = 1.; s += g<f32>(x); return s;'), 11);
      gives(file(top, `const g = ${name}; let s = 1.; s += g<f32>(x); return s;`), 11);
    }
  });

  it.each([
    ['a function', 'function m<T>(a: f32): f32 { return a * 5.; }\n', 'm'],
    ['an arrow function', 'const m = <T>(a: f32): f32 => a * 5.;\n', 'm'],
    [
      'a method that uses it in the body',
      'class C { static m<T extends f32>(a: f32): f32 { const q: f32 = a as T; return q * 5.; } }\n',
      'C.m',
    ],
  ])('a call that says no type argument to %s is refused, once', (_, top, name) => {
    const body = 'let s = 1.; s += g(x); return s;';
    const why = /TS8002: This call does not say what "T" is/;
    refusesOnce(file(`${top}const g = ${name};\n`, body), why);
    refusesOnce(file(top, `const g = ${name}; ${body}`), why);
  });
});

describe('a const that names a function that takes a function (issue #3339)', () => {
  it.each([
    ['a function', 'function m(k: (a: f32) => f32, a: f32): f32 { return k(a) + 1.; }\n', 'm'],
    [
      'a static method',
      'class C { static m(k: (a: f32) => f32, a: f32): f32 { return k(a) + 1.; } }\n',
      'C.m',
    ],
    [
      'a static method whose type parameter nothing uses',
      'class C { static m<T>(k: (a: f32) => f32, a: f32): f32 { return k(a) + 1.; } }\n',
      'C.m',
    ],
  ])('is called as %s', (_, top, name) => {
    const body = 'let s = 1.; s += CALL((q) => q * 2., x); return s;';
    gives(file(`${top}const g = ${name};\n`, body.replace('CALL', 'g')), 6);
    gives(file(`${top}class H { static k = ${name}; }\n`, body.replace('CALL', 'H.k')), 6);
  });
});
