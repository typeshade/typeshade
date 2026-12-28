// Verifies: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../../testing/typescript-value.js';

const F = 'type F = (a: f32) => f32;\nfunction g1(a: f32): f32 { return a + 1.; }\n';
const setter =
  'class A { static m(a: f32): f32 { return a; } }\nclass B extends A { static set m(v: F) {} }\n';
const getter =
  'class A { static v: f32 = 1.; }\nclass B extends A { static get v(): f32 { return 2.; } }\n';

const refuses = (body: string, classes: string, sentence: string): void => {
  bothRefuse(fragmentProgram(body, F + classes), 'TS8035', sentence);
};

const noGetter =
  '"B.m" has a setter and no getter, so there is nothing to read. Declare "get m()" beside the ' +
  'setter.';

describe('a static setter with no getter', () => {
  it('is what a call through a choice, a comparison and a held value say', () => {
    refuses('let k: f32 = 2.; return (k > 1. ? B.m : g1)(1.);', setter, noGetter);
    refuses('return B.m === g1 ? 1. : 0.;', setter, noGetter);
    refuses('const x: F = B.m; return 1.;', setter, noGetter);
  });

  it('is what a static field that names it says', () => {
    refuses('return 1.;', `${setter}class S { static z: F = B.m; }\n`, noGetter);
  });

  it('takes the advice', () => {
    const both = setter.replace('static set', 'static get m(): F { return g1; } static set');
    takesAsTypeScript(fragmentProgram('return B.m(1.);', F + both), 'f', [], 2);
  });
});

describe('a static getter read where a module value is made', () => {
  const late = (kind: string): string =>
    `"B.v" is a getter, and a module ${kind} has its value before any function runs. Read "B.v" ` +
    'inside the function that uses it.';

  it('is refused in a constant, in a static field and in a variable', () => {
    refuses('return K;', `${getter}const K = B.v;\n`, late('constant'));
    refuses('return S.k;', `${getter}class S { static k: f32 = B.v; }\n`, late('constant'));
    bothRefuse(
      fragmentProgram(
        'return A.k;',
        'class A { static get #v(): f32 { return 1.; } static k: f32 = A.#v; }\n',
      ),
      'TS8035',
      late('constant').replaceAll('B.v', 'A.#v'),
    );
    refuses('n = n + 1.; return n;', `${getter}let n = B.v;\n`, late('variable'));
  });

  it('takes the advice', () => {
    takesAsTypeScript(fragmentProgram('return B.v;', F + getter), 'f', [], 2);
  });

  it('is not the member of a nested namespace whose emitted name is the same', () => {
    takesAsTypeScript(
      fragmentProgram(
        'return A.N.f(1.) + A_N.k();',
        'class A_N { static set f(v: f32) {} static k(): f32 { return 1.; } }\n' +
          'namespace A { export namespace N { export function f(a: f32): f32 { return a; } } }\n',
      ),
      'f',
      [],
      2,
    );
  });
});
