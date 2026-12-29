// Verifies: Rule 6.3, Rule 8.18, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const METHOD = 'm<T extends f32>(a: T): f32 { return a * 5.; }';
const DECLARED = `function ${METHOD}\n`;
const ARROW = 'const m = <T extends f32>(a: T): f32 => a * 5.;\n';
const APPLY = 'function ap(k: (a: f32) => f32, x: f32): f32 { return k(x); }\n';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}export function f(x: f32): f32 { ${body} }\n`;

const linked = {
  fileName: '/a.shade.ts',
  compile: {
    readDocument: (path: string): string | undefined =>
      path.includes('m.shade')
        ? `"use typeshade";\nexport ${DECLARED}export class L { static k = m; }\n`
        : undefined,
  },
};

function gives(source: string, expected: number, options = {}): void {
  expect(bothTake(source, options).result.eval('f', [2])).toBe(expected);
}

const TARGETS: readonly (readonly [string, string, string])[] = [
  ['a static method of the class', '', `static ${METHOD} static k = C.m;`],
  ['a static method of another class', `class O { static ${METHOD} }\n`, 'static k = O.m;'],
  ['a function', DECLARED, 'static k = m;'],
  ['an arrow function', ARROW, 'static k = m;'],
  ['a const that names a function', `${DECLARED}const n = m;\n`, 'static k = n;'],
  ['a function of a namespace', `namespace N { export ${DECLARED}}\n`, 'static k = N.m;'],
  ['another static field', DECLARED, 'static j = m; static k = C.j;'],
];

describe.each(TARGETS)(
  'a static field that names %s that is generic (issue #3339)',
  (_, top, members) => {
    const inClass = (more = ''): string => `${top}class C { ${members} ${more} }\n`;

    it('is taken where nothing calls it', () => {
      gives(file(inClass(), 'return x;'), 2);
      gives(file(`${top}class C { ${members} }\nclass D extends C {}\n`, 'return x;'), 2);
    });

    it('is called as the function', () => {
      gives(file(inClass(), 'return C.k(x);'), 10);
      gives(file(inClass(), 'return C.k<f32>(x);'), 10);
      gives(file(inClass(), 'C.k(x); return x;'), 2);
    });

    it('is called through a class that extends it, and through "this"', () => {
      gives(file(`${inClass()}class D extends C {}\n`, 'return D.k(x);'), 10);
      gives(file(inClass('static r(a: f32): f32 { return this.k(a); }'), 'return C.r(x);'), 10);
    });

    it('is called through a const that names it', () => {
      gives(file(`${inClass()}const g = C.k;\n`, 'return g(x);'), 10);
      gives(file(inClass(), 'const g = C.k; return g(x);'), 10);
    });

    it('is a function value where a function type is written', () => {
      gives(file(`${inClass()}${APPLY}`, 'return ap(C.k, x);'), 10);
      gives(file(inClass(), 'const g: (a: f32) => f32 = C.k; return g(x);'), 10);
    });

    it('is equal to itself', () => {
      gives(file(inClass(), 'return C.k === C.k ? 1. : 0.;'), 1);
    });
  },
);

describe('a static field that names a generic function (issue #3339)', () => {
  const own = `class C { static ${METHOD} static n<T extends f32>(a: T): f32 { return a; } static k = C.m; }\n`;

  it('leaves the function as it is under its own name', () => {
    gives(file(own, 'return C.m(x);'), 10);
    gives(file(`class C { static ${METHOD} }\nclass D { static k = C.m; }\n`, 'return x;'), 2);
  });

  it('is equal to that function and to no other', () => {
    gives(file(own, 'return C.k === C.m ? 1. : 0.;'), 1);
    gives(file(own, 'return C.k === C.n ? 1. : 0.;'), 0);
    gives(file(`${own}const g = C.k;\n`, 'return g === C.m ? 1. : 0.;'), 1);
  });

  it('gives each call its own type arguments', () => {
    const top =
      'class C { static m<T extends f32 | vec3>(a: T): T { return a; } static readonly k = C.m; }\n';
    gives(file(top, 'return C.k(x) + C.k(vec3(x)).x;'), 4);
  });

  it('is taken with a function type written on it', () => {
    const top = `${DECLARED}class C { static k: (a: f32) => f32 = m; }\n`;
    gives(file(top, 'return x;'), 2);
    gives(file(top, 'return C.k(x);'), 10);
  });

  it('is replaced by the field of a class that extends it', () => {
    const top =
      `${DECLARED}function n<T extends f32>(a: T): f32 { return a; }\n` +
      'class C { static k = m; }\nclass D extends C { static k = n; }\n';
    gives(file(top, 'return C.k(x) + D.k(x);'), 12);
  });

  it('is called from another file', () => {
    const top = 'import { L } from "./m.shade";\n';
    gives(file(top, 'return x;'), 2, linked);
    gives(file(top, 'return L.k(x);'), 10, linked);
    gives(file(`${top}class C { static k = L.k; }\n`, 'return C.k(x);'), 10, linked);
  });

  it('is private where it says so', () => {
    const top = `${DECLARED}class C { private static k = m; static r(a: f32): f32 { return C.k(a); } }\n`;
    gives(file(top, 'return C.r(x);'), 10);
    const why =
      'typeshade TS8035: "C.k" is private, so only the body of "C" may name it. ' +
      'Reach it through a public member of "C".';
    for (const body of ['return C.k(x);', 'const g = C.k; return g(x);']) {
      const halves = bothHalves(file(top, body));
      expect(halves.compiler).toEqual([why]);
      expect(halves.editor).toContain(why);
    }
  });

  it('is refused where the program writes it', () => {
    bothRefuse(
      file(`${DECLARED}class C { static k = m; }\n`, 'C.k = C.k; return x;'),
      'TS8035',
      'Static field "C.k" holds a function and the program writes it, so it is a variable of the ' +
        'module, and a module variable that holds a function is not supported yet.',
    );
  });

  it('is refused as a value that no type gives an instance', () => {
    bothRefuse(
      file(own, 'let g = C.k; return g(x);'),
      'TS8099',
      '"C.k" is a function, and a shader has no function values: nothing at run time can hold one, ' +
        'return one or choose between two. Call it where its value is needed, "C.k(...)", or hand it ' +
        'to a parameter that takes a function (Rule 8.18).',
    );
  });

  it('in a generic class is taken and not called, as the field of a plain function is', () => {
    const top = `${DECLARED}class C<U extends f32> { static k = m; }\n`;
    gives(file(top, 'return x;'), 2);
    bothRefuse(
      file(top, 'return C.k(x);'),
      'TS8022',
      '"C.k" is a static of a class with type parameters, and reading it through "C" is not ' +
        'supported yet here. Declare "k" in a class with no type parameters, and read it there.',
    );
  });
});

describe('the nearest static member decides which generic function a name calls (issue #3339)', () => {
  const two = `${DECLARED}function n<T extends f32>(a: T): f32 { return a * 7.; }\n`;
  const merged = `${two}class C { }\nnamespace C { export const k = m; }\nclass D extends C { }\n`;

  it.each([
    [
      'a field over a field',
      'class C { static k = m; }\nclass D extends C { static k = n; }\n',
      'return D.k(x) + C.k(x);',
      24,
    ],
    [
      'a method over a field',
      'class C { static k = m; }\nclass D extends C { static k(a: f32): f32 { return a * 3.; } }\n',
      'return D.k(x);',
      6,
    ],
    [
      'a field over a method',
      'class C { static k(a: f32): f32 { return a * 3.; } }\nclass D extends C { static k = m; }\n',
      'return D.k(x);',
      10,
    ],
    [
      'a getter over a field',
      'class C { static k = m; }\n' +
        'class D extends C { static get k(): (a: f32) => f32 { return n; } }\n',
      'return D.k(x);',
      14,
    ],
    [
      'the class that a static method is called on',
      'class C { static k = m; static r(a: f32): f32 { return this.k(a); } }\n' +
        'class D extends C { static k = n; }\n',
      'return D.r(x) + C.r(x);',
      24,
    ],
  ])('%s', (_, top, body, value) => {
    gives(file(two + top, body), value);
  });

  it('a name of the namespace beside the class that is extended', () => {
    gives(file(merged, 'return D.k(x);'), 10);
    gives(file(merged, 'const g = D.k; return g(x);'), 10);
    gives(file(`${merged}const g: (a: f32) => f32 = D.k;\n`, 'return g(x);'), 10);
  });
});

describe('a generic function that a namespace names, read as a value', () => {
  const HEAD =
    'type F = (a: f32) => f32;\nfunction k<T>(a: T): f32 { return 7.; }\n' +
    'function g1(a: f32): f32 { return a + 1.; }\nfunction ap(h: F): f32 { return h(2.); }\n';
  const PLACES = [
    ['a namespace', 'namespace N { export const g = k; }\n', 'N.g'],
    ['a nested one', 'namespace N { export namespace M { export const g = k; } }\n', 'N.M.g'],
    ['a second name', 'namespace N { export const h = k; export const g = h; }\n', 'N.g'],
    ['one beside "N_g"', 'const N_g = g1;\nnamespace N { export const g = k; }\n', 'N.g'],
  ] as const;
  const READS = [
    ['an argument', '', 'ap(R)', 7],
    ['a constant', 'const v: F = R;', 'v(1.)', 7],
    ['an arm of a choice', 'const v: F = x > 0. ? R : g1;', 'v(1.)', 7],
    ['an assigned value', 'let v: F = g1; if (x > 0.) { v = R; }', 'v(3.)', 7],
    ['an element', 'const v: array<F, 2> = [g1, R];', 'v[1](3.)', 7],
    ['a side of "==="', 'const v: F = R;', '(v === R ? 1. : 2.)', 1],
  ] as const;
  describe.each(PLACES)('%s', (_, place, name) => {
    it.each(READS)('is %s', (_as, before, value, want) => {
      const source =
        `"use typeshade";\n${HEAD}${place}` +
        `export function f(x: f32): f32 { ${before.replaceAll('R', name)} return ${value.replaceAll('R', name)}; }\n`;
      takesAsTypeScript(source, 'f', [2], want);
    });
  });

  it.each([
    ['a constant', 'export const g = k;'],
    ['a generic function', 'export function g<T>(a: T): f32 { return 7.; }'],
  ])('is the getter that the merged class inherits, not %s of its name', (_, member) => {
    const source =
      `"use typeshade";\n${HEAD}` +
      'class A { static get g(): F { return g1; } static set g(v: F) {} }\nclass C extends A {}\n' +
      `namespace C { ${member} }\nexport function f(x: f32): f32 { return ap(C.g); }\n`;
    takesAsTypeScript(source, 'f', [2], 3);
  });
});
