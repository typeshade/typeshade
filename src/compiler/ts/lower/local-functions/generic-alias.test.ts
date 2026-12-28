// Verifies: Rule 6.3, Rule 8.18, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const DECLARED = 'function m<T extends f32>(a: T): f32 { return a * 5.; }\n';
const ARROW = 'const m = <T extends f32>(a: T): f32 => a * 5.;\n';
const EXPRESSION = 'const m = function <T extends f32>(a: T): f32 { return a * 5.; };\n';
const STATIC = 'class C { static m<T extends f32>(a: T): f32 { return a * 5.; } }\n';
const APPLY = 'function ap(k: (a: f32) => f32, x: f32): f32 { return k(x); }\n';

const entry = (body: string): string => `export function f(x: f32): f32 { ${body} }`;
const file = (top: string, body: string): string => `"use typeshade";\n${top}${entry(body)}\n`;

const LIBRARY = `"use typeshade";\nexport ${DECLARED}export const k = m;\nexport const w = <T extends f32>(a: T): f32 => a * 7.;\n`;
const linked = {
  fileName: '/a.shade.ts',
  compile: {
    readDocument: (path: string): string | undefined =>
      path.includes('m.shade') ? LIBRARY : undefined,
  },
};

function gives(source: string, expected: number, options = {}): ReturnType<typeof bothTake> {
  const halves = bothTake(source, options);
  expect(halves.result.eval('f', [2])).toBe(expected);
  return halves;
}

describe('a const that names a generic function is another name of it (issue #3339)', () => {
  it.each([
    ['a function declaration', DECLARED],
    ['an arrow function', ARROW],
    ['a function expression', EXPRESSION],
  ])('of %s, at the top of a file and in a function', (_, generic) => {
    gives(file(`${generic}const g = m;\n`, 'return g(x);'), 10);
    gives(file(generic, 'const g = m; return g(x);'), 10);
  });

  it.each([
    ['type arguments', 'const g = m;\n', 'return g<f32>(x);', 10],
    ['an alias of an alias', 'const k = m;\nconst g = k;\n', 'return g(x);', 10],
    ['a local alias of a module alias', 'const g = m;\n', 'const k = g; return k(x);', 10],
    ['a local alias of a local alias', '', 'const g = m; const k = g; return k(x);', 10],
    ['parentheses', 'const g = (m);\n', 'return g(x);', 10],
    ['a call for its effect', 'const g = m;\n', 'g(x); return x;', 2],
    ["a builtin's name", 'const sin = m;\n', 'return sin(x);', 10],
    ["a builtin's name in a function", '', 'const sin = m; return sin(x);', 10],
    ['a function that is handed over', `${APPLY}const g = m;\n`, 'return ap(g, x);', 10],
    ['a local alias that is handed over', APPLY, 'const g = m; return ap(g, x);', 10],
    [
      'a call in a module arrow',
      'const g = m;\nconst w = (a: f32): f32 => g(a);\n',
      'return w(x);',
      10,
    ],
    [
      'a call in a local arrow',
      '',
      'const g = m; const w = (a: f32): f32 => g(a); return w(x);',
      10,
    ],
    [
      'a call before its line in the file',
      'const w = (a: f32): f32 => g(a);\nconst g = m;\n',
      'return w(x);',
      10,
    ],
    ['no use', 'const g = m;\n', 'return x;', 2],
  ])('takes %s', (_, top, body, expected) => {
    gives(file(DECLARED + top, body), expected);
  });

  it('gives each call its own type arguments', () => {
    const top = 'function m<T extends f32 | vec3>(a: T): T { return a; }\nconst g = m;\n';
    gives(file(top, 'return g(x) + g(vec3(x)).x;'), 4);
  });

  it('emits what the call of the function emits', () => {
    const direct = gives(file(DECLARED, 'return m(x);'), 10).result;
    const alias = gives(file(`${DECLARED}const g = m;\n`, 'return g(x);'), 10).result;
    const local = gives(file(DECLARED, 'const g = m; return g(x);'), 10).result;
    expect([alias.wgsl, alias.glsl]).toEqual([direct.wgsl, direct.glsl]);
    expect([local.wgsl, local.glsl]).toEqual([direct.wgsl, direct.glsl]);
  });

  it('is the function that it names when the two are compared', () => {
    gives(file(`${DECLARED}const g = m;\n`, 'return g === m ? 1. : 0.;'), 1);
    gives(file(DECLARED, 'const g = m; return g === m ? 1. : 0.;'), 1);
  });

  it('shows the types of a call on hover, and the generic type on its declaration', () => {
    const halves = gives(file(`${DECLARED}const g = m;\n`, 'return g(x);'), 10);
    expect(halves.hover('g(x)')).toContain('const g: (a: f32) => f32');
    expect(halves.hover('g = m')).toContain('const g: <T extends f32>(a: T) => f32');
  });
});

describe('the function is one of a namespace, a class or another file (issue #3339)', () => {
  it.each([
    ['a function', `namespace N { export ${DECLARED}}\n`, 'N.m'],
    ['an arrow function', `namespace N { export ${ARROW}}\n`, 'N.m'],
    ['an alias', `namespace N { ${DECLARED}export const g = m; }\n`, 'N.g'],
  ])('%s of a namespace', (_, top, member) => {
    gives(file(`${top}const g = ${member};\n`, 'return g(x);'), 10);
    gives(file(top, `const g = ${member}; return g(x);`), 10);
    gives(file(top, `return ${member}(x);`), 10);
  });

  it('a static method, also an inherited one', () => {
    gives(file(`${STATIC}const g = C.m;\n`, 'return g(x);'), 10);
    gives(file(STATIC, 'const g = C.m; return g(x);'), 10);
    gives(file(`${STATIC}class D extends C {}\nconst g = D.m;\n`, 'return g(x);'), 10);
    gives(file(`${STATIC}${APPLY}const g = C.m;\n`, 'return ap(g, x);'), 10);
  });

  it.each([
    ['a function', 'import { m } from "./m.shade";\nconst g = m;\n', 'return g(x);', 10],
    ['an arrow function', 'import { w } from "./m.shade";\nconst g = w;\n', 'return g(x);', 14],
    [
      'a function in a function',
      'import { m } from "./m.shade";\n',
      'const g = m; return g(x);',
      10,
    ],
    ['an alias', 'import { k } from "./m.shade";\n', 'return k(x);', 10],
    ['a renamed alias', 'import { k as z } from "./m.shade";\n', 'return z(x);', 10],
    [
      'a member of the file',
      'import * as M from "./m.shade";\nconst g = M.k;\n',
      'return g(x);',
      10,
    ],
  ])('%s that is imported', (_, top, body, expected) => {
    gives(file(top, body), expected, linked);
  });
});

describe('the name is read where the alias is declared (issue #3339)', () => {
  it.each([
    ['a variable of the caller', 'const g = m;\n', 'const m = 2.; return g(x) + m;', 12],
    ['a variable of a block', '', 'const g = m; { const m = 2.; return g(x) + m; }', 12],
    [
      'a function of a block',
      '',
      'const g = m; { const m = (a: f32): f32 => a * 100.; return g(x) + m(x); }',
      210,
    ],
    [
      'a generic function of a block',
      '',
      'const g = m; { const m = <T extends f32>(a: T): f32 => a * 100.; return g(x) + m(x); }',
      210,
    ],
    ['a local alias over a module constant', 'const g = 3.;\n', 'const g = m; return g(x);', 10],
  ])('%s hides nothing from it', (_, top, body, expected) => {
    gives(file(DECLARED + top, body), expected);
  });

  it('names the function of its own block among two of one name', () => {
    const body =
      'const m = <T extends f32>(a: T): f32 => a * 5.; const g = m; ' +
      '{ const m = <T extends f32>(a: T): f32 => a * 100.; return g(x) + m(x); }';
    gives(file('', body), 210);
  });

  it('hides a class of the caller from a static method', () => {
    gives(file(`${STATIC}const g = C.m;\n`, 'const C = 2.; return g(x) + C;'), 12);
  });

  it('carries what a local generic function reads and writes', () => {
    const reads =
      'const q = x * 2.; const m = <T extends f32>(a: T): f32 => a * q; const g = m; ' +
      'const w = (z: f32): f32 => g(z) + 1.; return w(x);';
    gives(file('', reads), 9);
    const writes =
      'let q = 1.; const m = <T extends f32>(a: T): f32 => { q += a; return q; }; ' +
      'const g = m; g(x); g(x); return q;';
    gives(file('', writes), 5);
    const literal =
      'const m = <T extends f32>(a: T): f32 => a * x; const g = m; ' +
      'const o: O = { r(a: f32) { return g(a); } }; return o.r(5.);';
    gives(file('interface O { r(a: f32): f32 }\n', literal), 10);
  });

  it('is hidden by a parameter of its name', () => {
    const top = `${DECLARED}const g = m;\nfunction w(g: (a: f32) => f32, x: f32): f32 { return g(x); }\n`;
    gives(file(top, 'return w((a) => a, x);'), 2);
  });
});

describe('a const with a function type names one instance (issue #3339)', () => {
  it.each([
    ['an arrow function', ARROW, 'm'],
    ['a static method', STATIC, 'C.m'],
    ['an alias', `${DECLARED}const k = m;\n`, 'k'],
  ])('of %s', (_, top, name) => {
    gives(file(`${top}const g: (a: f32) => f32 = ${name};\n`, 'return g(x);'), 10);
  });

  it('refuses a generic function that takes a function, once', () => {
    const top =
      'function m<T extends f32>(k: (a: f32) => f32, a: T): f32 { return k(a); }\n' +
      'const g: (k: (a: f32) => f32, a: f32) => f32 = m;\n';
    bothRefuse(file(top, 'return g((q) => q, x);'), 'TS8099', asValue('m'));
  });
});

const asValue = (name: string): string =>
  `"${name}" is a function, and a shader has no function values: nothing at run time can hold one, ` +
  `return one or choose between two. Call it where its value is needed, "${name}(...)", or hand it ` +
  `to a parameter that takes a function (Rule 8.18).`;

describe('a call that the function refuses is refused under the alias, once (issue #3339)', () => {
  const both = (top: string, body: string): [string, string] => [
    file(DECLARED + top.replaceAll('$', 'm'), body.replaceAll('$', 'm')),
    file(`${DECLARED}const g = m;\n${top.replaceAll('$', 'g')}`, body.replaceAll('$', 'g')),
  ];

  it.each([
    [
      'a parameter default',
      'function q(x: f32, y: f32 = $(2.)): f32 { return x + y; }\n',
      'return q(x);',
    ],
    ['a module constant', 'const K = $(2.);\n', 'return x + K;'],
    ['a wrong argument', '', 'return $(vec3(x));'],
    ['two arguments', '', 'return $(x, x);'],
    ['two type arguments', '', 'return $<f32, f32>(x);'],
    ['an unknown argument', '', 'return $(zz);'],
  ])('%s', (_, top, body) => {
    const [direct, alias] = both(top, body);
    const want = bothHalves(direct).compiler.map((line) =>
      line.replace('"m(2.)"', '"g(2.)"').replace('"m" expects', '"g" expects'),
    );
    expect(want).toHaveLength(1);
    const got = bothHalves(alias);
    expect(got.compiler).toEqual(want);
    expect(got.editor).toEqual(want);
  });

  it('a function that is refused where it is declared', () => {
    const top =
      'function m<N extends number>(a: array<f32, N>): f32 { return a[0]; }\nconst g = m;\n';
    const halves = bothHalves(file(top, 'return g([x, x]);'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toContain('"m" uses "N" as an array length');
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('a call above the line of a local alias', () => {
    bothRefuse(
      file(DECLARED, 'const y = g(x); const g = m; return y;'),
      'TS8004',
      '"g" is not a function that can be called here.',
    );
  });

  it('a let that holds the function, as before', () => {
    bothRefuse(file(DECLARED, 'let g = m; return g(x);'), 'TS8099', asValue('m'));
  });

  it('a constant that hides the alias', () => {
    bothRefuse(
      file(`${DECLARED}const g = m;\n`, 'const g = 2.; return g(x);'),
      'TS8004',
      '"g" is not a function that can be called here.',
    );
  });
});

describe('an alias keeps the access of the method that it names (issue #3339)', () => {
  const OWN = 'm<T extends f32>(a: T): f32 { return a * 5.; }';
  const refusals = {
    private:
      '"C.m" is private, so only the body of "C" may name it. Reach it through a public member of "C".',
    protected:
      '"C.m" is protected, so only "C" and the classes that extend it may name it. ' +
      'Reach it through a public member of "C".',
  };

  it.each(['private', 'protected'] as const)('a %s generic static method', (access) => {
    for (const method of [OWN, OWN.replace('<T extends f32>(a: T)', '(a: f32)')]) {
      const top = `${APPLY}class C { ${access} static ${method} }\n`;
      for (const body of [
        'const g = C.m; return g(x);',
        'const g = (C.m); const h = g; return h(x) + h(x);',
        'const g = C.m; return ap(g, x);',
        'const w = (a: f32): f32 => { const g = C.m; return g(a); }; return w(x);',
        'return C.m(x);',
      ]) {
        const halves = bothHalves(file(top, body));
        const why = `typeshade TS8035: ${refusals[access]}`;
        expect(halves.compiler).toEqual([why]);
        expect(halves.editor.filter((line) => line === why)).toHaveLength(1);
      }
    }
  });

  it('is taken in the body that may name it', () => {
    const inside = 'static r(x: f32): f32 { const g = C.m; return g(x); }';
    gives(file(`class C { private static ${OWN} ${inside} }\n`, 'return C.r(x);'), 10);
    gives(
      file(
        `class C { protected static ${OWN} }\nclass D extends C { ${inside} }\n`,
        'return D.r(x);',
      ),
      10,
    );
  });
});
