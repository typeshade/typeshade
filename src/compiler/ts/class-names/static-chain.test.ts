// Verifies: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../testing/typescript-value.js';
import { compileModule } from '../../../core/oracle.js';

const F =
  'type F = (a: f32) => f32;\n' +
  'type Ctor = new (...args: any[]) => object;\n' +
  'function g1(a: f32): f32 { return a + 1.; }\n' +
  'function g2(a: f32): f32 { return a + 2.; }\n';
const P = 'class P { x: f32 = 0.; static v: f32 = 1.; static m(a: f32): f32 { return a; } }\n';

const mixin = (members: string): string =>
  `function Mx<T extends Ctor>(S: T) { return class extends S { ${members} }; }\n`;

const program = (body: string, classes: string): string => fragmentProgram(body, F + classes);

const takes = (body: string, classes: string, want: number): void => {
  takesAsTypeScript(program(body, classes), 'f', [], want);
};

const refuses = (body: string, classes: string, sentence: string, code = 'TS8035'): void => {
  bothRefuse(program(body, classes), code, sentence);
};

describe('a static of a mixin is a static of the class that applies it', () => {
  const field = `${P}${mixin('static v: f32 = 2.; static m: F = g2;')}class B extends Mx(P) {}\n`;

  it('hides the static of the base, of the same kind or of another', () => {
    takes('return B.v * 10. + B.m(1.);', field, 23);
    takes('return P.v * 10. + P.m(1.);', field, 11);
  });

  it('is read by a module constant, a static field, "this", "super" and a subclass', () => {
    takes(
      'return K * 10. + C.z;',
      `${field}const K = B.v;\nclass C { static z: f32 = B.v; }\n`,
      22,
    );
    takes(
      'return C.a() * 100. + C.b() * 10. + C.m(1.);',
      `${field}class C extends B { static a(): f32 { return this.v; }\n` +
        '  static b(): f32 { return super.v; } }\n',
      223,
    );
  });

  it('is applied through a constant, and the nearer of two mixins hides the other', () => {
    const inner =
      'function In<T extends Ctor>(S: T) { return class extends S { static v: f32 = 7.; }; }\n';
    takes('return B.v;', `${P}${mixin('')}${inner}const M = Mx(In(P));\nclass B extends M {}\n`, 7);
    takes(
      'return B.v;',
      `${P}${mixin('static v: f32 = 2.;')}${inner}class B extends Mx(In(P)) {}\n`,
      2,
    );
  });

  it('has its value before a static field of the class reads it', () => {
    takes(
      'return B.w + D;',
      `${P}${mixin('static readonly c = 2;')}` +
        'class B extends Mx(P) { static readonly w = this.c + 1.; }\nconst D = B.w * 10.;\n',
      33,
    );
  });

  it('has one place for each class that applies the mixin, and a write reaches it', () => {
    const two =
      P +
      mixin('static c: f32 = 5.; static set(v: f32): void { this.c = v; }') +
      'class B extends Mx(P) {}\nclass D extends Mx(P) {}\n';
    takes('B.set(9.); D.set(4.); return B.c * 10. + D.c;', two, 94);
    takes('D.set(5.); B.c = 7.; return B.c * 10. + D.c;', two, 75);
  });

  it('an arrow function of the mixin reads the static that the class does not hide', () => {
    const arrow = `${P}${mixin('static c: f32 = 5.; static k: F = (a: f32): f32 => a + this.c;')}`;
    takes('return B.k(1.);', `${arrow}class B extends Mx(P) {}\n`, 6);
    refuses(
      'return B.k(1.);',
      `${arrow}class B extends Mx(P) { static c: f32 = 6.; }\n`,
      '"this.c" in a static field of the mixin "Mx(…)" names the "c" of the class that the mixin ' +
        'returns, and "B" declares one over it. A shader keeps one static of a name here, so ' +
        'reading the one of the mixin is not supported yet. Rename one of them.',
    );
  });

  it('refuses "super" to a static of the mixin that an assignment gives the class anew', () => {
    refuses(
      'B.c = 7.; return B.r();',
      `${P}${mixin('static c: f32 = 5.;')}class B extends Mx(P) { static r(): f32 { return super.c; } }\n`,
      '"super.c" names the static "c" of the mixin "Mx(…)", and an assignment gives "B" a static ' +
        '"c" of its own. A shader keeps one static of a name here, so reading the one of the ' +
        'mixin is not supported yet. Rename one of them.',
    );
  });
});

describe('a static above a class with type parameters', () => {
  for (const [kind, member] of [
    ['field', 'static m: F = g2;'],
    ['arrow', 'static m: F = (a) => a + 2.;'],
    ['method', 'static m(a: f32): f32 { return a + 2.; }'],
    ['getter', 'static get m(): F { return g2; }'],
  ] as const) {
    it(`${kind}: is read through the class below`, () => {
      takes(
        'const g = B.m; return B.m(1.) * 10. + g(1.);',
        `class A { static m(a: f32): f32 { return a; } }\nclass G<T> extends A { ${member} }\n` +
          'class B extends G<f32> {}\n',
        33,
      );
    });
  }

  it('a function that a field holds is read through the class itself', () => {
    const chain = 'class G<T> { static m: F = g2; }\n';
    takes('let k: f32 = 2.; const g = G.m; return g(1.) + (k > 1. ? G.m : g1)(1.);', chain, 6);
  });

  it('says what to write where the class itself is read', () => {
    refuses(
      'return G.m(1.);',
      'class G<T> { static m(a: f32): f32 { return a; } }\n',
      '"G.m" is a static of a class with type parameters, and reading it through "G" is not ' +
        'supported yet here. Declare "m" in a class with no type parameters, and read it there.',
      'TS8022',
    );
    takes('return G0.m(1.);', 'class G0 { static m(a: f32): f32 { return a; } }\n', 1);
  });
});

describe('an exported member of a namespace merged with a class', () => {
  const chain =
    'class A { static m: F = g1; static v: f32 = 1.; }\nclass B extends A {}\n' +
    'namespace B { export function m(a: f32): f32 { return a + 2.; } export const v: f32 = 5.; }\n' +
    'class C extends B {}\n';

  it('is the static that a subclass, a module constant and "super" read', () => {
    takes('return C.m(1.) * 10. + C.v;', chain, 35);
    takes('return K * 10. + Q(1.);', `${chain}const K = C.v;\nconst Q: F = C.m;\n`, 53);
    takes(
      'return S.r();',
      `${chain}class S extends C { static r(): f32 { return super.m(1.) * 10. + super.v; } }\n`,
      35,
    );
  });

  it('is not the member of a nested namespace whose emitted name is the same', () => {
    takes(
      'return A_N.K * 10. + A.N.K + Q;',
      'class A_N { static get K(): f32 { return 7.; } }\n' +
        'namespace A { export namespace N { export const K: f32 = 2.; } }\nconst Q = A.N.K;\n',
      74,
    );
  });

  it('is kept with a class that another file imports', () => {
    const lib =
      '"use typeshade"\nexport type F = (a: f32) => f32;\n' +
      'export function g1(a: f32): f32 { return a + 1.; }\n' +
      'export function g2(a: f32): f32 { return a + 2.; }\n' +
      'export class A { static m(a: f32): f32 { return a; } }\nexport class B extends A {}\n' +
      'export namespace B { export const m = g2; }\n';
    const main = fragmentProgram(
      'return C.m(1.) * 10. + B.m(1.);',
      "import { B } from './lib.shade.ts';\nclass C extends B {}\n",
    );
    const { result } = bothTake(main, {
      compile: {
        readDocument: (path: string) => (path.endsWith('lib.shade.ts') ? lib : undefined),
      },
    });
    expect(compileModule(result.module!).fns['f']!()).toBe(33);
  });
});

describe('a write through "this" is of each class whose static method runs it', () => {
  const base = 'class A { static n: f32 = 1.; static bump(): void { this.n = 7.; } }\n';
  const after = (hides: string): string => `${base}${hides}const K = B.n;\n`;
  const body = 'A.bump(); B.bump(); return K * 10. + A.n;';

  it('a field or a merged function that hides the method leaves the static a constant', () => {
    takes(body, after('class B extends A { static n: f32 = 5.; static bump(): void {} }\n'), 57);
    takes(
      body,
      after('class B extends A { static n: f32 = 5.; static bump = (): void => {}; }\n'),
      57,
    );
    takes(
      body,
      after(
        'class B extends A { static n: f32 = 5.; }\nnamespace B { export function bump(): void {} }\n',
      ),
      57,
    );
  });
});
