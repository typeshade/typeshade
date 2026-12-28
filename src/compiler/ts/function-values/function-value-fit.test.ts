// Verifies: Rule 8.17, Rule 8.18, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothHalves, bothTake, NO_LIBRARY_WARNING } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type F1 = (a: f32) => f32;
type F2 = (a: f32, b: f32) => f32;
type FO = (a: f32, b?: f32) => f32;
type R = (...a: f32[]) => f32;
`;

const program = (declarations: string, body = 'return 0.;'): string =>
  `${HEAD}${declarations}\nexport function t(k: f32): f32 { ${body} }`;

function runs(source: string, want = typescriptValue(source, 't', [3])): void {
  expect(() => takesAsTypeScript(source, 't', [3], want)).not.toThrow();
}

function givesOnTheCpu(source: string, want: number): void {
  const { result } = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const run = compileModule(result.module!, { precision: 'f32' }).fns['t'] as (k: number) => number;
  expect(run(3)).toBe(want);
}

function bothSay(source: string, said: string): void {
  const halves = bothHalves(source);
  expect(halves.compiler).toContain(said);
  expect(halves.editor).toContain(said);
}

const OWN_OPTIONAL: [string, (w: string) => string][] = [
  ['a const', (w) => `const q: ${w} = g; return q;`],
  ['a return', () => 'return g;'],
  ['an assignment', (w) => `let q: ${w}; q = g; return q;`],
  ['a ternary arm', () => 'return 1. > 0. ? g : undefined;'],
  ['a field', () => 'const o: O = { g: g }; return o.g;'],
  ['a class field', () => 'return new K(g).g;'],
  ['an array element', (w) => `const a: array<${w}, 1> = [g]; return a[0];`],
  ['a call result', () => 'const h = mk(); return h;'],
];

describe('a value of the wanted type under an optional keeps its type', () => {
  for (const [type, made] of [
    ['FO', '(x, y?) => x + 2.'],
    ['R', '(x: f32, y: f32) => x + y'],
  ] as const) {
    it.each(OWN_OPTIONAL)(`${type}: %s`, (_, body) => {
      const w = `${type} | undefined`;
      runs(
        program(
          `function mk(): ${type} { return ${made}; }\n` +
            `interface O { g: ${w} }\n` +
            `class K { g: ${w}; constructor(g: ${type}) { this.g = g; } }\n` +
            `function pf(): ${w} { const g: ${type} = mk(); ${body(w)} }`,
          `const d: ${type} = mk(); const v = pf() ?? d; return v(k, 1.);`,
        ),
      );
    });
  }

  it.each(['null', 'null | undefined'])('FO | %s', (absent) => {
    runs(
      program(
        `function mk(): FO { return (x, y?) => x + 2.; }\n` +
          `function pf(): FO | ${absent} { const g = mk(); return g; }`,
        'const d: FO = mk(); const v = pf() ?? d; return v(k);',
      ),
    );
  });

  it('a method value as an optional of its own optional type', () => {
    givesOnTheCpu(
      program(
        'class C { m(a: f32, b?: f32): f32 { return a + (b ?? 2.); } }\n' +
          'function pf(): FO | undefined { const c = new C(); return c.m; }',
        'const d: FO = (a) => 0.; const v = pf() ?? d; return v(k);',
      ),
      5,
    );
  });

  it('a method value as an optional of a type of more parameters', () => {
    givesOnTheCpu(
      program(
        'class C { n: f32 = 1.; m(a: f32): f32 { return a + this.n; } }\n' +
          'function pf(): F2 | undefined { const c = new C(); return c.m; }',
        'const d: F2 = (x, y) => 0.; const v = pf() ?? d; return v(k, 1.);',
      ),
      4,
    );
  });

  it.each([
    'class C { static s(a: f32): f32 { return a; } }\nfunction pf(): G { return C.s; }',
    'class C { m(a: f32): f32 { return a; } }\nfunction pf(): G { const c = new C(); return c.m; }',
  ])('a method value whose result may be absent: %s', (declarations) => {
    givesOnTheCpu(
      program(`type G = (a: f32) => f32 | undefined;\n${declarations}`, 'return pf()(k) ?? 0.;'),
      3,
    );
  });
});

const OBJECT =
  "the function would be handed a copy of the object, so a write would not reach the caller's. " +
  'Declare the parameter of the function with exactly the wanted type.';

const MV =
  'class P { x: f32 = 1.; }\ntype B = (p: P) => f32;\n' +
  'function mv(p?: P): f32 { if (p !== undefined) { p.x += 1.; return p.x; } return 0.; }\n';

describe('a parameter that is an object is not lifted into an optional', () => {
  const object = (from: string, to: string): string =>
    `typeshade TS8099: A value of type ${from} as ${to} is not supported yet: ${OBJECT}`;

  it.each([
    ['function pf(): B { return mv; }', '(p1: P) => f32'],
    ['const g: B = mv;', '(p1: P) => f32'],
    ['function pf(): B { const g: B = mv; return g; }', '(p1: P) => f32'],
    ['function pf(): B | undefined { return mv; }', '((p1: P) => f32) | undefined'],
  ])('%s', (declaration, to) => {
    bothSay(program(`${MV}${declaration}`), object('(p1: P | undefined) => f32', to));
  });

  it.each([
    ['interface P { x: f32 }', 'P'],
    ['', 'array<f32, 2>'],
  ])('%s %s', (declaration, p) => {
    bothSay(
      program(
        `${declaration}\nfunction mv(p?: ${p}): f32 { return 1.; }\n` +
          `function pf(): (p: ${p}) => f32 { return mv; }`,
      ),
      object(`(p1: ${p} | undefined) => f32`, `(p1: ${p}) => f32`),
    );
  });
});

describe('a parameter is left out only where it is declared so', () => {
  it.each(['F1', 'F1 | undefined'])('not for a type that holds undefined: %s', (wanted) => {
    const halves = bothHalves(
      program(
        `function f(a: f32, b: f32 | undefined): f32 { return a; }\n` +
          `function pf(): ${wanted} { return f; }`,
      ),
    );
    expect(halves.compiler.join()).toContain('Function "pf" return type mismatch');
    expect(halves.editor.join()).toContain('Function "pf" return type mismatch');
  });

  it.each([
    ['function f(a: f32): f32 | undefined { return a; }', 'f32 | undefined'],
    ['function f(a: f32): void {}', 'void'],
  ])('and the result is checked beside it: %s', (declaration, result) => {
    const source = program(`${declaration}\nfunction pf(): FO { return f; }`);
    bothSay(
      source,
      `typeshade TS8003: Function "pf" return type mismatch: declared (p1: f32, p2?: f32) => f32, ` +
        `got (p1: f32) => ${result}.`,
    );
  });
});

const DEFAULT_LATER = (declared: string): string =>
  'typeshade TS8099: The default for "v" is a function written there, or a generic one, which ' +
  'is not supported yet: name a function of the file that is not generic, or declare ' +
  `"v: ${declared} = undefined" and take the value in the body with "??".`;

describe('a parameter default', () => {
  const defaulted = (value: string): string =>
    program(
      `function h(a: f32, b: f32): f32 { return a; }\nfunction mk(x: i32): F2 { return h; }\n` +
        `function gen<T>(a: T): T { return a; }\n` +
        `function u(v: F2 | undefined = ${value}): F2 | undefined { return v; }\n` +
        `function pf(): F2 | undefined { return u(); }`,
    );

  it.each(['(a: f32) => a + 1.', '((a: f32) => a)', 'function (a: f32) { return a; }', 'gen'])(
    'that would have to be made says so: %s',
    (value) => {
      bothSay(defaulted(value), DEFAULT_LATER('F2 | undefined'));
    },
  );

  it.each([
    ['(a: f32, b: f32, c: f32) => a', 'TS8019: This function takes 3 parameter(s)'],
    ['void 0', 'TS8099: Unsupported expression "void 0".'],
    ['mk(1n)', 'TS8099: Unsupported expression "1n".'],
    ['/x/', 'TS8099: Unsupported expression "/x/".'],
  ])('keeps its own error: %s', (value, said) => {
    const halves = bothHalves(defaulted(value));
    expect(halves.compiler.join()).toContain(said);
    expect(halves.compiler.join()).not.toContain('not supported yet');
  });

  it.each([
    '(a: f32) => nope(a)',
    '(a: f32) => a + colr',
    '(a: f32) => { return a; }',
    '(a: f32) => n(a)',
  ])('does not read the body of an arrow: %s', (value) => {
    const halves = bothHalves(
      program(
        `const n = (a: f32): f32 => a;\n` +
          `function u(color: f32 = 1., v: F2 | undefined = ${value}): f32 { return color; }`,
        'return u();',
      ),
    );
    expect(halves.compiler).toEqual([DEFAULT_LATER('F2 | undefined')]);
  });

  it('takes what the sentence advises', () => {
    runs(
      program(
        'function u(v: F2 | undefined = undefined): f32 {' +
          ' const w: F2 = v ?? ((a, b) => a + 1.); return w(3., 1.); }',
        'return u();',
      ),
    );
  });
});

const LATER = 'is not supported yet: write an arrow function of the wanted type that calls it.';

describe('a sentence of a value that does not fit', () => {
  const MADE_F1 = 'function f(a: f32): f32 { return a + 1.; }\n';
  const OPTIONAL = (absent: string): string =>
    `typeshade TS8099: A value of type ((p1: f32) => f32) | ${absent} as ` +
    `((p1: f32, p2: f32) => f32) | ${absent} is not supported yet`;

  it.each(['undefined', 'null'])(
    'writes an optional function type in parentheses, and its advice keeps %s',
    (absent) => {
      const made =
        MADE_F1 +
        `function g(a: f32): f32 { return a * 100.; }\n` +
        `function a(n: f32): F1 | ${absent} { if (n > 0.) { return f; } return ${absent}; }\n`;
      const sentence =
        `${OPTIONAL(absent)}: name the value "it", write "const z: (p1: f32) => f32 = it ?? f" ` +
        `with any function "f" of that type, and then "it === ${absent} ? ${absent} : " before ` +
        `an arrow function of the wanted type that calls "z".`;
      for (const body of ['return a(n);', 'const m = a(n); return m;']) {
        bothSay(program(`${made}function pf(n: f32): F2 | ${absent} { ${body} }`), sentence);
      }
      runs(
        program(
          `${made}function pf(n: f32): F2 | ${absent} { const it = a(n); ` +
            `const z: F1 = it ?? g; return it === ${absent} ? ${absent} : (x, y) => z(x); }\n` +
            `function val(n: f32): f32 {` +
            ` const d: F2 = (x, y) => 100.; const v = pf(n) ?? d; return v(3., 0.); }`,
          'return val(1.) * 1000. + val(-1.);',
        ),
      );
    },
  );

  it('gives no advice where the value may be absent in two ways', () => {
    bothSay(
      program(
        'function a(): F1 | null | undefined { return null; }\n' +
          'function pf(): F2 | null | undefined { return a(); }',
      ),
      `${OPTIONAL('null | undefined')}.`,
    );
  });

  it.each(['function pf(): Y { return f; }', 'function pf(): Y { const g: X = f; return g; }'])(
    'a result that may also be null is not supported yet: %s',
    (declaration) => {
      bothSay(
        program(
          'type X = (a: f32) => f32 | undefined;\ntype Y = (a: f32) => f32 | null | undefined;\n' +
            `function f(a: f32): f32 | undefined { return a; }\n${declaration}`,
        ),
        'typeshade TS8099: A value of type (p1: f32) => f32 | undefined as ' +
          `(p1: f32) => f32 | null | undefined ${LATER}`,
      );
    },
  );

  it('says only why a place cannot be written, where the wrapper cannot be made', () => {
    const halves = bothHalves(
      program(
        'class P { x: f32 = 1.; }\ntype B = (p: P) => void;\n' +
          'function mv(p: P): f32 { p.x += 1.; return p.x; }\nfunction pf(): B { return mv; }',
        'const o = new P(); pf()(o); return o.x;',
      ),
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toContain('TS8073: "mv" writes its parameter "p"');
  });

  it.each([
    [
      'function d(a: f32, b: f32 = 4., c: f32 = 7.): f32 { return a + b + c; }\n' +
        'function pf(): FO { return d; }',
      '(p1: f32, p2: f32, p3: f32) => f32 as (p1: f32, p2?: f32) => f32',
      'function pf(): FO { return (a, b?) => d(a, b); }',
      'return pf()(k);',
    ],
    [
      'function d(a: f32, b: f32 = 4.): f32 { return a + b; }\n' +
        'type X = (a: f32, b: f32 | undefined) => f32;\nfunction pf(): X { return d; }',
      '(p1: f32, p2: f32) => f32 as (p1: f32, p2: f32 | undefined) => f32',
      'function pf(): X { return (a, b) => d(a, b); }',
      'return pf()(k, undefined);',
    ],
  ])('says a default is not supported yet: %s', (declarations, types, advised, body) => {
    bothSay(program(declarations), `typeshade TS8099: A value of type ${types} ${LATER}`);
    runs(program(declarations.replace(/function pf\(\).*$/, advised), body));
  });

  it('leaves an argument to the sentence of the argument', () => {
    const halves = bothHalves(
      program(
        'function h(a: f32, b?: f32): f32 { return a; }\nfunction mk(): FO { return h; }\n' +
          'function u(g: F1): f32 { return g(1.); }',
        'return u(mk());',
      ),
    );
    expect(halves.compiler.join()).toContain(
      'Argument 1 of "u" is (p1: f32, p2?: f32) => f32, and "u" takes (p1: f32) => f32.',
    );
  });

  it('names no function that the compiler made', () => {
    const source = program(
      'type X = (a: vec3i | null) => f32;\ntype Y = (a: vec3i | undefined) => f32;\n' +
        'function n(a: vec3i | null): f32 { return 1.; }\n' +
        'function u(a: vec3i | undefined): f32 { return 2.; }\n' +
        'function p3(): (a: vec3i | null, b: f32) => f32 { return n; }\n' +
        'function p4(): (a: vec3i | undefined, b: f32) => f32 { return u; }',
      'return p3()(vec3i(1), 1.) + p4()(vec3i(1), 1.);',
    );
    expect(bothHalves(source).compiler.join()).not.toContain('fewer_value');
  });
});

describe('a method or a file constant gives the value that JavaScript gives', () => {
  const G = 'type G = (a: f32) => f32 | undefined;\n';

  it.each(['', 'b: f32'])('a method of parameters "%s" wanted with an optional result', (own) => {
    const call = own === '' ? '5.' : 'b + 1.';
    for (const declarations of [
      `class C { static s(${own}): f32 { return ${call}; } }\nconst v: G = C.s;`,
      `class C { static s(${own}): f32 { return ${call}; } }\nfunction pf(): G { return C.s; }\n` +
        'const v = (a: f32) => pf()(a);',
      `class C { s(${own}): f32 { return ${call}; } }\n` +
        'function pf(): G { const c = new C(); return c.s; }\nconst v = (a: f32) => pf()(a);',
      `class B { s(${own}): f32 { return ${call}; } }\nclass C extends B {}\n` +
        'function pf(): G { const c = new C(); return c.s; }\nconst v = (a: f32) => pf()(a);',
    ]) {
      givesOnTheCpu(program(`${G}${declarations}`, 'return v(k) ?? 0.;'), own === '' ? 5 : 4);
    }
  });

  it('a static method of fewer parameters, and a function, as a file constant', () => {
    givesOnTheCpu(
      program(`${G}function s(): f32 { return 5.; }\nconst v: G = s;`, 'return v(k) ?? 0.;'),
      5,
    );
  });

  const FO = 'function fo(a: f32, b?: f32): f32 { return a + (b ?? 2.); }\n';

  it.each([
    [`${FO}function pf(): F1 { const g = fo; const q: F1 = g; return q; }`, 'return pf()(k);', 5],
    [`${FO}const G1: F1 = fo;`, 'return G1(k);', 5],
    [`${FO}class C { static G: F1 = fo; }`, 'return C.G(k);', 5],
    [
      'function d(a: f32, b: f32 = 4.): f32 { return a + b; }\nconst G1: F1 = d;',
      'return G1(k);',
      7,
    ],
  ])('compiles %s', (declarations, body, want) => {
    givesOnTheCpu(program(declarations, body), want);
  });

  it('says a default behind a local is not supported yet', () => {
    bothSay(
      program(
        'function d(a: f32, b: f32 = 4.): f32 { return a + b; }\n' +
          'function pf(): F1 { const g = d; const q: F1 = g; return q; }',
      ),
      `typeshade TS8099: A value of type (p1: f32, p2: f32) => f32 as (p1: f32) => f32 ${LATER}`,
    );
  });
});
