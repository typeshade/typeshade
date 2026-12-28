// Verifies: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  fragmentProgram,
  takesAsTypeScript,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const F =
  'type F = (a: f32) => f32;\n' +
  'type Ctor = new (...args: any[]) => object;\n' +
  'function g1(a: f32): f32 { return a + 1.; }\n' +
  'function g2(a: f32): f32 { return a + 2.; }\n';

const applied = (members: string, own = '', base = ''): string =>
  `function M<T extends Ctor>(S: T) { return class extends S { ${members} }; }\n` +
  `class A { x: f32 = 0.; ${base} }\nclass B extends M(A) { ${own} }\n`;

const program = (body: string, classes: string): string => fragmentProgram(body, F + classes);

const takes = (body: string, classes: string, want: number): void => {
  takesAsTypeScript(program(body, classes), 'f', [], want);
};

const refuses = (body: string, classes: string, sentence: string): void => {
  const source = program(body, classes);
  expect(typeof typescriptValue(source)).toBe('number');
  bothRefuse(source, 'TS8035', sentence);
};

const replaced = (member: string): string =>
  `"super.${member}" names the static "${member}" of the mixin "M(…)", and a declaration over the ` +
  'mixin replaces it. A shader keeps one static of a name here, so there is no value of the ' +
  'mixin to reach. Rename one of them.';

describe('a static of a mixin under an exported member of the merged namespace', () => {
  const mixins = {
    'a held function': 'static m: F = g1;',
    'an arrow': 'static m = (a: f32): f32 => a + 1.;',
    'a method': 'static m(a: f32): f32 { return a + 1.; }',
  };
  const exported = {
    constant: 'export const m: F = g2;',
    function: 'export function m(a: f32): f32 { return a + 2.; }',
  };
  for (const [kind, member] of Object.entries(mixins)) {
    for (const [other, over] of Object.entries(exported)) {
      it(`${kind}: every read gives the exported ${other}`, () => {
        const classes =
          applied(member, '', 'static m: F = g1;') +
          `namespace B { ${over} export function t(): f32 { return m(1.); } }\nclass C extends B {}\n`;
        takes('return B.m(1.) * 10. + B.t();', classes, 33);
        takes(
          'const h = B.m; return C.m(1.) * 100. + Q(1.) * 10. + h(1.);',
          `${classes}const Q: F = C.m;\n`,
          333,
        );
      });
    }
  }

  it('is compared as the function that a call runs', () => {
    const classes = `${applied(mixins['a held function'])}namespace B { ${exported.constant} }\n`;
    takes('return (B.m === g2 ? 10. : 0.) + (B.m === g1 ? 100. : 0.) + B.m(1.);', classes, 13);
  });

  it('a number, an array and an object of functions give the exported value', () => {
    const over = (member: string, value: string): string =>
      `${applied(member)}namespace B { ${value} }\nclass C extends B {}\nconst Q = C.v;\n`;
    takes('return B.v * 10. + Q;', over('static v: f32 = 1.;', 'export const v: f32 = 5.;'), 55);
    takes(
      'return B.v[1] * 10. + Q[0];',
      over('static v: array<f32, 2> = [1., 2.];', 'export const v: array<f32, 2> = [5., 6.];'),
      65,
    );
    takes(
      'return B.v.f(1.);',
      `${applied('static v: { f: F } = { f: g1 };')}namespace B { export const v: { f: F } = { f: g2 }; }\n`,
      3,
    );
  });

  it('"super" reaches a method or an arrow under it, and names a value that has no place', () => {
    const classes = (member: string): string =>
      applied(
        `${member} static r(): f32 { return this.m(1.); }`,
        'static q(): f32 { return super.m(1.); }',
      ) + `namespace B { ${exported.constant} }\nclass C extends B {}\n`;
    const body = 'return B.r() * 100. + B.q() * 10. + C.q();';
    takes(body, classes(mixins['a method']), 322);
    takes(body, classes(mixins['an arrow']), 322);
    refuses(body, classes(mixins['a held function']), replaced('m'));
    refuses(
      'return B.q();',
      applied('static v: f32 = 1.;', 'static q(): f32 { return super.v; }') +
        'namespace B { export const v: f32 = 5.; }\n',
      replaced('v'),
    );
  });

  it('"super" to an arrow under it that names "this" is refused', () => {
    refuses(
      'return B.q();',
      applied(
        'static v: f32 = 1.; static m = (a: f32): f32 => a + this.v;',
        'static q(): f32 { return super.m(1.); }',
      ) + `namespace B { ${exported.constant} }\n`,
      replaced('m'),
    );
  });
});

describe('a static field of a mixin that nothing reads', () => {
  const written = applied('static w: f32 = this.v * 2.;', '', 'static v: f32 = 3.;').replace(
    'T extends Ctor',
    'T extends Ctor & { v: f32 }',
  );
  const under = applied(
    'static v: f32 = 1.; static k: F = (a) => a + this.v;',
    'static v: f32 = 2.;',
  );
  const getter = applied('static get v(): f32 { return 3.; } static readonly w = this.v * 2.;');

  it('stops no program for what its initializer reads or holds', () => {
    takes('A.v = 4.; return A.v;', written, 4);
    takes('return B.v;', under, 2);
    takes('return B.v;', getter, 3);
    for (const field of ['static s = "abc";', 'static o = { a: 1. };', 'static n: f32;']) {
      takes('return B.v;', applied(`${field} static v: f32 = 2.;`), 2);
    }
  });

  it('nor where only another such field reads it', () => {
    const both = applied('static v: f32 = 2.; static s = "abc"; static w = this.s;');
    takes('return B.v;', both, 2);
  });

  it('nor where a read of its name is of another class or of a value', () => {
    takes(
      'const p: P = { s: 3. }; return p.s + D.s;',
      `interface P { s: f32 }\nclass D { static s: f32 = 4.; }\n${applied('static s = "abc";')}`,
      7,
    );
  });

  it('is kept where a field that is read, "this", "super" or a subclass reads it', () => {
    const three = applied(
      'static a: f32 = 2.; static b: f32 = this.a * 2.; static c: f32 = 5.; static d: f32 = 7.;',
      'static r(): f32 { return this.c; } static s(): f32 { return super.d; }',
    );
    takes('return B.b * 100. + B.r() * 10. + B.s();', three, 457);
    takes('return C.a;', `${three}class C extends B {}\n`, 2);
  });

  it('says why where it is read', () => {
    refuses(
      'A.v = 4.; return B.w;',
      written,
      '"B.v" is a static that the program assigns, and a module constant that reads one is not ' +
        'supported yet. Declare the first value as a constant, and use it in both places.',
    );
    refuses(
      'return B.w;',
      getter,
      '"B.v" is a getter, and a module constant has its value before any function runs. Read ' +
        '"B.v" inside the function that uses it.',
    );
  });
});

describe('a static that the program assigns, read where a module value is made', () => {
  const late = (shown: string, kind: string): string =>
    `"${shown}" is a static that the program assigns, and a module ${kind} that reads one is not ` +
    'supported yet. Declare the first value as a constant, and use it in both places.';

  it('is refused with its reason, and the advice compiles', () => {
    const cls = 'class A { static v: f32 = 3.; }\n';
    refuses('A.v = 4.; return Q;', `${cls}const Q = A.v * 2.;\n`, late('A.v', 'constant'));
    refuses('A.v = 4.; return q;', `${cls}let q = A.v * 2.;\n`, late('A.v', 'variable'));
    refuses(
      'A.v = 4.; return A.w;',
      'class A { static v: f32 = 3.; static w: f32 = this.v * 2.; }\n',
      late('A.v', 'constant'),
    );
    takes(
      'A.v = 4.; return Q + A.v;',
      'const V = 3.;\nclass A { static v: f32 = V; }\nconst Q = V * 2.;\n',
      10,
    );
  });
});

describe('a static function held through "this"', () => {
  it('is the one of the class that the call names', () => {
    for (const [a, b] of [
      ['static m: F = g1;', 'static m: F = g2;'],
      ['static m(a: f32): f32 { return a + 1.; }', 'static m(a: f32): f32 { return a + 2.; }'],
    ]) {
      takes(
        'return A.r() * 10. + B.r();',
        `class A { ${a} static r(): f32 { const h = this.m; return h(1.); } }\n` +
          `class B extends A { ${b} }\n`,
        23,
      );
    }
  });
});
