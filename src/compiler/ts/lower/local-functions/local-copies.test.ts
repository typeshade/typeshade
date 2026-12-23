import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const program = (body: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

type Form = readonly [name: string, want: number, body: string, top?: string];

const takes = (forms: readonly Form[]): void => {
  for (const [name, want, body, top] of forms) {
    it(name, () => {
      takesAsTypeScript(program(body, top), 'h', [2.5], want);
    });
  }
};

const EV_OD =
  'function ev<T>(v: T, n: i32): i32 { if (n <= 0) { return k; } return od(v, n - 1) + 1; }\n' +
  'function od<T>(v: T, n: i32): i32 { if (n <= 0) { return 10 * k; } return ev(v, n - 1) + 2; }\n';

const ID = 'function id<T>(v: T): f32 { return k; }\n';
const TWICE = 'function twice<T>(v: T): f32 { return id(v) + id(v); }\n';

describe('a call cycle of local functions compiled once per set of type arguments (issue 2432)', () => {
  takes([
    [
      'two generic functions that call each other',
      0,
      'function ev<T>(v: T, n: i32): i32 { if (n <= 0) { return 1; } return od(v, n - 1); }\n' +
        'function od<T>(v: T, n: i32): i32 { if (n <= 0) { return 0; } return ev(v, n - 1); }\n' +
        'return f32(ev(x, 3));',
    ],
    [
      'a generic function that calls itself with another type argument',
      4,
      'function g<T>(v: T, n: i32): f32 { if (n <= 0) { return 1.; } return g(i32(1), n - 1) + 1.; }\n' +
        'return g(x, 3);',
    ],
    [
      'a function with a number parameter that calls itself',
      1,
      'function c(v: number, n: i32): f32 { if (n <= 0) { return 1.; } return c(v, n - 1); }\n' +
        'return c(x, 2);',
    ],
    [
      'two functions with number parameters that call each other, at two widths',
      9,
      'function a(v: number, n: i32): f32 { if (n <= 0) { return f32(v); } return b(v, n - 1) + 1.; }\n' +
        'function b(v: number, n: i32): f32 { if (n <= 0) { return 0.5; } return a(v, n - 1); }\n' +
        'return a(x, 2) + a(3, 2) + a(3, 1);',
    ],
    [
      'a cycle that reads a captured variable, entered at each of its functions',
      51,
      `const k: i32 = i32(x);\n${EV_OD}` +
        'return f32(ev(x, 3)) + f32(od(u32(1), 2)) + f32(od(x, 1));',
    ],
    [
      'a cycle through a local function that is not generic',
      148,
      'const k: i32 = 5;\n' +
        'function a<T>(v: T, n: i32): i32 { if (n <= 0) { return k; } return b(n - 1) + 1; }\n' +
        'function b(n: i32): i32 { if (n <= 0) { return 1; } return c(u32(n), n - 1) + a(1., n - 1); }\n' +
        'function c<T>(v: T, n: i32): i32 { return a(v, n) * 2; }\n' +
        'return f32(a(x, 6));',
    ],
    [
      'a cycle that hands a capturing function to another function',
      7,
      'const k = x;\nconst f = (v: f32): f32 => v + k;\n' +
        'function ap(g: (v: f32) => f32, v: f32): f32 { return g(v); }\n' +
        'const tw = <T>(v: T, n: i32): f32 => { if (n <= 0) { return 0.; } return ap(f, 1.) + tw(v, n - 1); };\n' +
        'return tw(x, 2);',
    ],
  ]);

  it('makes one copy for one set of type arguments, whichever function calls it', () => {
    const { result } = takesAsTypeScript(
      program(
        'const d = <T>(v: T): T => v;\nconst b = <T>(v: T): T => d(v);\n' +
          'const c = <T>(v: T): T => d(v);\nreturn b(x) + c(x) + d(x);',
      ),
      'h',
      [2.5],
      7.5,
    );
    expect(
      result
        .module!.funcs.map((f) => f.name)
        .filter((n) => n.startsWith('h_'))
        .sort(),
    ).toEqual(['h_b_f32', 'h_c_f32', 'h_d_f32']);
  });

  it('refuses a function whose copies never end, with one sentence', () => {
    const sentence =
      '"g" calls itself, with a type made anew for each call, so there is no last copy of it ' +
      'to compile. This is not supported yet (change 0163).';
    const one = 'g(array<T, 1>(v), n - 1)';
    for (const calls of [one, `${one} + g(array<T, 2>(v, v), n - 1)`]) {
      bothRefuse(
        program(
          `function g<T>(v: T, n: i32): f32 { if (n <= 0) { return 1.; } return ${calls}; }\n` +
            'return g(x, 2);',
        ),
        'TS8031',
        sentence,
      );
    }
  });

  it('refuses functions inside each other whose copies never end, and does not run out of stack', () => {
    bothRefuse(
      program(
        'function g<T>(v: T, n: i32): f32 {\nconst q = <U>(u: U, m: i32): f32 => {\n' +
          'const r = <W>(w: W, m: i32): f32 => { if (m <= 0) { return 1.; } return r(array<W, 1>(w), m - 1) + q(w, m - 1); };\n' +
          'if (m <= 0) { return 1.; }\nreturn r(u, m) + g(u, m - 1);\n};\nreturn q(v, n);\n}\nreturn g(x, 2);',
      ),
      'TS8031',
      '"r" calls itself, with a type made anew for each call, so there is no last copy of it ' +
        'to compile. This is not supported yet (change 0163).',
    );
  });

  it('refuses a cycle that writes no result type', () => {
    bothRefuse(
      program(
        'function a<T>(v: T, n: i32) { if (n <= 0) { return 1.; } return b(v, n - 1); }\n' +
          'function b<T>(v: T, n: i32) { return a(v, n); }\nreturn a(x, 2);',
      ),
      'TS8031',
      '"a" calls itself and does not write its result type. A function in a call cycle writes its ' +
        'result type, which is not supported yet: write the result type of "a" (change 0163).',
    );
  });
});

const inMethod = (body: string): string =>
  `class C { constructor(public a: f32) {}\n k(x: f32): f32 {\n${body}\n} }`;
const CALL_K = 'return new C(x).k(x);';
const THIS_ID = 'const id = <T>(v: T): f32 => this.a;\n';

describe('a local function that calls one that captures passes what it captures (issue 2433)', () => {
  takes([
    ['two generic functions', 6, `const k: f32 = 3.;\n${ID}${TWICE}return twice(x);`],
    [
      'two functions with number parameters',
      6,
      'const k: f32 = 3.;\nfunction id(v: number): f32 { return k; }\n' +
        'function twice(v: number): f32 { return id(v) + id(v); }\nreturn twice(x);',
    ],
    [
      'a function that is not generic and calls a generic one',
      6,
      `const k: f32 = 3.;\n${ID}function twice(v: f32): f32 { return id(v) + id(v); }\nreturn twice(x);`,
    ],
    [
      'two functions that are not generic',
      6,
      'const k: f32 = 3.;\nfunction id(v: f32): f32 { return k; }\n' +
        'function twice(v: f32): f32 { return id(v) + id(v); }\nreturn twice(x);',
    ],
    [
      'a captured variable that the called function writes',
      17,
      'let k = 3.;\nk = 4.;\nfunction id<T>(v: T): f32 { k = k + 1.; return k; }\n' +
        `${TWICE}return twice(x) + k;`,
    ],
    [
      'a writing function that two functions and the owner call',
      211,
      'let k = 1.;\nfunction add<T>(v: T, by: f32): f32 { k = k + by; return k; }\n' +
        'function a<T>(v: T): f32 { return add(v, 1.) * 10.; }\nfunction b(v: f32): f32 { return add(v, 2.) * 10.; }\n' +
        'const s = a(x) + b(x);\nreturn s + k * 10. + add(x, 107.);',
    ],
    [
      '`this` of the method, beside an object literal whose method has its own',
      57.5,
      CALL_K,
      inMethod(
        `${THIS_ID}const o = { a: 50., m(): f32 { const z = (q: f32): f32 => q * this.a; return z(1.); } };\n` +
          'return o.m() + id(1.) + this.a + id(x);',
      ),
    ],
    [
      'a caller with a variable of the same name',
      108.5,
      'const k = x * 3.;\nconst id = (v: f32): f32 => k + v;\n' +
        '{ const k = 100.; const tw = <T>(v: T): f32 => k + id(1.); return tw(x); }',
    ],
    [
      'two blocks that declare the same names',
      32,
      'let s = 0.;\n' +
        '{ const k = 2.; const id = <T>(v: T): f32 => k; const tw = <T>(v: T): f32 => id(v); s = s + tw(x); }\n' +
        '{ const k = 30.; const id = <T>(v: T): f32 => k; const tw = <T>(v: T): f32 => id(v); s = s + tw(x); }\n' +
        'return s;',
    ],
    [
      'a variable declared in a loop',
      10.5,
      'let s = 0.;\nfor (let i = 0; i < 3; i++) {\nconst k = f32(i) * x;\n' +
        'const id = <T>(v: T): f32 => k;\nconst tw = <T>(v: T): f32 => id(v) + 1.;\ns = s + tw(i);\n}\nreturn s;',
    ],
    [
      'a function handed to the function around both',
      8.5,
      'const k = x * 3.;\nconst f = (v: f32): f32 => v + k;\n' +
        'function outer(g: (v: f32) => f32): f32 {\nfunction mid<T>(v: T): f32 { return g(1.); }\n' +
        'function tw<T>(v: T): f32 { return mid(v); }\nreturn tw(x);\n}\nreturn outer(f);',
    ],
    [
      'a function handed to the function two levels out',
      3.5,
      'const ho = (g: (v: f32) => f32): f32 => {\n' +
        'const t = <T>(v: T): f32 => { const w = (z: f32): f32 => g(z); return w(1.); };\nreturn t(2.);\n};\n' +
        'const k = x;\nreturn ho((v) => v + k);',
    ],
    [
      '`this`, through a function and an arrow function inside it',
      2.5,
      CALL_K,
      inMethod(
        `${THIS_ID}function f<T>(v: T): f32 { const z = (q: f32): f32 => id(q); return z(1.); }\nreturn f(1.);`,
      ),
    ],
    [
      'an arrow function written as an argument',
      5,
      `const k = x;\n${ID}function ap(g: (v: f32) => f32): f32 { return g(1.); }\n` +
        'return ap((v) => id(v)) + ap(id);',
    ],
    [
      '`this`, through an arrow function',
      5,
      CALL_K,
      inMethod(`${THIS_ID}const tw = <T>(v: T): f32 => id(v) * 2.;\nreturn tw(x);`),
    ],
    [
      '`this`, through a function that has none of its own',
      7.5,
      CALL_K,
      inMethod(`${THIS_ID}function tw(v: f32): f32 { return id(v) * 2.; }\nreturn tw(x) + id(x);`),
    ],
    [
      '`this`, written by the called function',
      17,
      CALL_K,
      inMethod(
        'const id = <T>(v: T): f32 => { this.a = this.a + 1.; return this.a; };\n' +
          'function tw(v: f32): f32 { return id(v) * 2.; }\nreturn id(x) + tw(x) + this.a;',
      ),
    ],
    [
      '`this` of a static method',
      9,
      'return C.k(x);',
      'class C { static s: f32 = 3.; static k(x: f32): f32 {\nconst id = <T>(v: T): f32 => this.s;\n' +
        'function tw<T>(v: T): f32 { return id(v) * 2.; }\nreturn tw(x) + id(1.);\n} }',
    ],
    [
      '`super`, through a function that has none of its own',
      5,
      'return new D(x).k(x);',
      'class B { constructor(public a: f32) {} m(): f32 { return this.a; } }\n' +
        'class D extends B { constructor(a: f32) { super(a); } override m(): f32 { return 100.; }\n' +
        'k(x: f32): f32 {\nconst id = <T>(v: T): f32 => super.m() + this.a;\n' +
        'function tw(v: f32): f32 { return id(v); }\nreturn tw(x);\n} }',
    ],
  ]);

  it('takes a callback of an array method that calls one', () => {
    for (const id of [ID, 'const id = (v: f32): f32 => k;\n']) {
      takesAsTypeScript(
        program(
          `const k = x;\n${id}const xs: array<f32, 2> = [x, 1.];\n` +
            'const ys = xs.map((v) => id(v) + v);\nreturn ys[0] + ys[1];',
        ),
        'h',
        [2.5],
        8.5,
      );
    }
  });

  it('still refuses a call before the captured variable is declared', () => {
    const early = (name: string): string =>
      `"${name}" reads "k", which is not declared yet where "${name}" is called: a let or a const ` +
      `is not there before its declaration, and TypeScript throws. Call "${name}" after "k" is declared.`;
    bothRefuse(
      program(`${ID}${TWICE}const y = twice(x);\nconst k: f32 = 3.;\nreturn y + twice(x);`),
      'TS8022',
      early('twice'),
    );
    bothRefuse(
      program(`${ID}const y = id(x);\nconst k: f32 = 3.;\nreturn y;`),
      'TS8022',
      early('id'),
    );
  });
});

describe('a copy reads the type parameters of its declaration, not those of its caller (Rule 8.9)', () => {
  takes([
    [
      'a caller with a type parameter of the same name',
      7.5,
      'return g(x) + g(u32(5));',
      'function g<T extends f32 | u32>(u: T): f32 {\n' +
        'function own<U>(v: U): f32 { const y: T = u; return f32(y); }\n' +
        'function tw<T>(v: T): f32 { return own(v); }\nreturn tw(i32(1));\n}',
    ],
    [
      'an arrow function argument that writes the type parameter of the calling function',
      6.5,
      'return g(x) + f32(g(u32(4)));',
      'function g<U>(u: U): U {\nfunction ap<A>(f: (w: A) => A, v: A): A { return f(v); }\n' +
        'function tw<Q>(q: Q): Q { return ap((w: Q): Q => w, q); }\nreturn tw(u);\n}',
    ],
  ]);
});
