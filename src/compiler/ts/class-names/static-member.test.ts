// Verifies: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../testing/typescript-value.js';

const F =
  'type F = (a: f32) => f32;\n' +
  'function g1(a: f32): f32 { return a + 1.; }\n' +
  'function g2(a: f32): f32 { return a + 2.; }\n';

const FUNCTIONS: Readonly<Record<string, (t: number) => string>> = {
  method: (t) => `static m(a: f32): f32 { return a + ${t}.; }`,
  field: (t) => `static m: F = g${t};`,
  arrow: (t) => `static m: F = (a: f32): f32 => a + ${t}.;`,
  readonly: (t) => `static readonly m: F = g${t};`,
  getter: (t) => `static get m(): F { return g${t}; }`,
};

const PAIRS = Object.keys(FUNCTIONS).flatMap((a) =>
  Object.keys(FUNCTIONS).map((b) => [a, b] as const),
);

const program = (body: string, classes: string): string => fragmentProgram(body, F + classes);

const takes = (body: string, classes: string, want: number): void => {
  takesAsTypeScript(program(body, classes), 'f', [], want);
};

const refuses = (body: string, classes: string, sentence: string): void => {
  bothRefuse(program(body, classes), 'TS8035', sentence);
};

describe('a static of a subclass hides the base static of its name, whatever the kind of each', () => {
  for (const [a, b] of PAIRS) {
    const two =
      `class A { ${FUNCTIONS[a]!(1)} }\nclass B extends A { ${FUNCTIONS[b]!(2)} }\n` +
      'class C extends B {}\n';

    it(`${a} under ${b}: a call and a constant, through two levels`, () => {
      takes('const g = C.m; return C.m(1.) * 10. + g(2.);', two, 34);
    });

    it(`${a} under ${b}: "this" in a static of the subclass, and "super"`, () => {
      takes(
        'return S.viaThis() * 10. + S.viaSuper();',
        two +
          'class S extends C {\n' +
          '  static viaThis(): f32 { return this.m(1.); }\n' +
          '  static viaSuper(): f32 { return super.m(2.); }\n' +
          '}\n',
        34,
      );
    });
  }

  it('"this" in a static method of the base reads the subclass static', () => {
    takes(
      'return B.run();',
      'class A { static m: F = g1; static run(): f32 { return this.m(1.); } }\n' +
        'class B extends A { static m(a: f32): f32 { return a + 2.; } }\n',
      3,
    );
  });

  it('a choice of functions reads the getter, not the base method', () => {
    takes(
      'let k: f32 = 2.; return (k > 1. ? B.m : g1)(1.);',
      'class A { static m(a: f32): f32 { return a; } }\n' +
        'class B extends A { static get m(): F { return g1; } }\n',
      2,
    );
  });

  it('a number member of each kind reads the nearest declaration', () => {
    takes(
      'return B.m * 100. + C.m * 10. + D.m;',
      'class A { static m: f32 = 1.; }\n' +
        'class B extends A { static get m(): f32 { return 2.; } }\n' +
        'class C extends B { static readonly m: f32 = 3.; }\n' +
        'class D extends C {}\n',
      233,
    );
  });

  it('a write reaches the field that hides an accessor, and leaves the base alone', () => {
    takes(
      'B.m = 9.; return B.m * 10. + A.m;',
      'class A { static get m(): f32 { return 1.; } static set m(v: f32) {} }\n' +
        'class B extends A { static m: f32 = 2.; }\n',
      91,
    );
  });

  describe('a setter alone hides the base value, and there is nothing to read', () => {
    const two =
      'class A { static m(a: f32): f32 { return a; } }\n' +
      'class B extends A { static set m(v: F) {} }\n';
    const sentence =
      '"B.m" has a setter and no getter, so there is nothing to read. Declare "get m()" ' +
      'beside the setter.';

    it('refuses a call', () => {
      refuses('return B.m(1.);', two, sentence);
    });

    it('refuses a constant', () => {
      refuses('const g = B.m; return 1.;', two, sentence);
    });

    it('refuses "super"', () => {
      refuses(
        'return S.r();',
        two + 'class S extends B { static r(): f32 { return super.m(1.); } }\n',
        '"super.m" has a setter and no getter above this class, so there is nothing to read.',
      );
    });
  });

  it('takes the class name a "super" read is refused with', () => {
    takes(
      'return B.r();',
      'class A { static m(a: f32): f32 { return a; } }\n' +
        'class B extends A { static r(): f32 { const g = A.m; return g(1.); } }\n',
      1,
    );
  });

  for (const [name, member] of Object.entries(FUNCTIONS)) {
    it(`${name}: read as a value through "super"`, () => {
      takes(
        'return B.r();',
        `class A { ${member(2)} }\n` +
          'class B extends A { static m: F = g1;\n' +
          '  static r(): f32 { const g = super.m; return g(1.) + (super.m === A.m ? 0. : 9.); } }\n',
        3,
      );
    });
  }

  it('calls the one function through "super", with no switch over the others of its type', () => {
    const source = program(
      'return B.r() + A.n(1.);',
      'class A { static m(a: f32): f32 { return a; } static n(a: f32): f32 { return a; } }\n' +
        'class B extends A { static r(): f32 { return super.m(1.); } }\n',
    );
    const { result } = takesAsTypeScript(source, 'f', [], 2);
    expect(result.wgsl).not.toContain('switch');
  });

  it('refuses a value through "super" of a function whose types the call decides', () => {
    refuses(
      'return B.r();',
      'class A { static m(a: f32, h: F): f32 { return h(a); } }\n' +
        'class B extends A { static r(): f32 { const g = super.m; return g(1., g1); } }\n',
      '"super.m" is a function that takes a function or whose types the call decides, and using ' +
        'one as a value through "super" is not supported yet. Call it where its value is needed.',
    );
  });

  it('refuses a private static through "super", called or read, whatever its kind', () => {
    const sentence =
      '"A.m" is private, so only the body of "A" may name it. Reach it through a public member of "A".';
    for (const member of [FUNCTIONS['method']!(1), FUNCTIONS['field']!(1)]) {
      for (const use of ['return super.m(1.);', 'const g = super.m; return g(1.);']) {
        const source = program(
          'return B.r();',
          `class A { private ${member} }\nclass B extends A { static r(): f32 { ${use} } }\n`,
        );
        const { compiler, editor } = bothHalves(source);
        expect(compiler).toEqual([`typeshade TS8035: ${sentence}`]);
        expect(editor).toContain(`typeshade TS8035: ${sentence}`);
      }
      takes(
        'return B.r();',
        `class A { protected ${member} }\n` +
          'class B extends A { static r(): f32 { return super.m(1.); } }\n',
        2,
      );
    }
  });

  it('a "#" static hides nothing: each class keeps its own', () => {
    const kinds = [
      ['static #v: f32 = 1.;', 'static #v: f32 = 2.;'],
      ['static get #v(): f32 { return 1.; }', 'static #v: f32 = 2.;'],
      ['static #v: f32 = 1.;', 'static get #v(): f32 { return 2.; }'],
    ] as const;
    for (const [base, own] of kinds) {
      takes(
        'return B.r() * 10. + B.q();',
        `class A { ${base} static r(): f32 { return A.#v; } }\n` +
          `class B extends A { ${own} static q(): f32 { return B.#v; } }\n`,
        12,
      );
    }
    refuses(
      'return B.r() * 10. + B.q();',
      'class A { static #m(a: f32): f32 { return a; } static r(): f32 { return A.#m(1.); } }\n' +
        'class B extends A { static #m(a: f32): f32 { return a + 1.; }\n' +
        '  static q(): f32 { return B.#m(1.); } }\n',
      '"B.#m" and "A.#m" would both be the function "B_m": a private name is emitted without ' +
        'its "#". Rename one of them.',
    );
  });
});
