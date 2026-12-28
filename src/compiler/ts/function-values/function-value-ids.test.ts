// Verifies: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type S3 = 'a' | 'b' | 'c';
type S2 = 'a' | 'b';
type AC = 'a' | 'c';
type BC = 'b' | 'c';
`;

const READ = "return r === 'c' ? 3. : r === 'b' ? 2. : 1.;";

const program = (declarations: string, body: string): string =>
  `${HEAD}${declarations}\nexport function t(k: f32): f32 { ${body} }`;

function runs(source: string): void {
  takesAsTypeScript(source, 't', [3], typescriptValue(source, 't', [3]));
}

function bothSay(source: string, said: string): void {
  const halves = bothHalves(source);
  expect(halves.compiler).toContain(said);
  expect(halves.editor).toContain(said);
}

const notYet = (from: string, to: string): string =>
  `typeshade TS8099: A value of type ${from} as ${to} is not supported yet: write the same ` +
  `string literals in both types.`;

const TEXT: Record<string, string> = {
  S3: '"a" | "b" | "c"',
  S2: '"a" | "b"',
  AC: '"a" | "c"',
  BC: '"b" | "c"',
};

const POSITIONS: [string, (pick: string) => string][] = [
  ['a return', (f) => `function pf(): X { return ${f}; }`],
  ['a const', (f) => `function pf(): X { const q: X = ${f}; return q; }`],
  ['an assignment', (f) => `function pf(): X { let q: X = z; q = ${f}; return q; }`],
  [
    'a field',
    (f) => `interface O { g: X }\nfunction pf(): X { const o: O = { g: ${f} }; return o.g; }`,
  ],
  ['an element', (f) => `function pf(): X { const l: array<X, 2> = [${f}, z]; return l[0]; }`],
  [
    'a held argument',
    (f) => `function id(q: X): X { return q; }\nfunction pf(): X { return id(${f}); }`,
  ],
];

const PICKS: [string, string][] = [
  ['one function', 's'],
  ['one of two', '1. > 0. ? s : s2'],
];

const both = (declare: (name: string) => string): string => `${declare('s')}\n${declare('s2')}\n`;

const PARAMETER = both((n) => `function ${n}(r: S3): f32 { ${READ} }`);
const result = (type: string, member: string): string =>
  both((n) => `function ${n}(a: f32): ${type} { return '${member}'; }`);

describe('a function type of a narrower set whose members keep their index', () => {
  for (const [position, declare] of POSITIONS) {
    it.each(PICKS)(`takes a parameter in ${position}: %s`, (_, pick) => {
      const made = `type X = (k: S2) => f32;\nfunction z(k: S2): f32 { return 9.; }\n${PARAMETER}`;
      runs(program(`${made}${declare(pick)}`, "const v = pf(); return v('b');"));
      runs(program(`${made}${declare(pick)}`, "const v = pf(); const b: S2 = 'b'; return v(b);"));
    });

    it.each(PICKS)(`takes a result in ${position}: %s`, (_, pick) => {
      const made = `type X = (a: f32) => S3;\nfunction z(a: f32): S3 { return 'c'; }\n${result('S2', 'b')}`;
      runs(program(`${made}${declare(pick)}`, `const v = pf(); const r: S3 = v(k); ${READ}`));
    });

    it(`lifts a result into an optional in ${position}`, () => {
      const made =
        `type X = (a: f32) => S3 | undefined;\n` +
        `function z(a: f32): S3 | undefined { return undefined; }\n${result('S2', 'b')}`;
      runs(program(`${made}${declare('s')}`, `const v = pf(); const r: S3 = v(k) ?? 'a'; ${READ}`));
    });
  }

  it.each([
    [
      'a parameter',
      "function u(q: (k: S2) => f32): f32 { const b: S2 = 'b'; return q(b); }",
      PARAMETER,
      'return u(s);',
    ],
    [
      'a result',
      `function u(q: (a: f32) => S3): f32 { const r: S3 = q(1.); ${READ} }`,
      result('S2', 'b'),
      'return u(s);',
    ],
    [
      'a default',
      `function u(q: (a: f32) => S3 = s): f32 { const r: S3 = q(1.); ${READ} }`,
      result('S2', 'b'),
      'return u(s2);',
    ],
    [
      'a constant of the file',
      'const g: (a: f32) => S3 = s;',
      result('S2', 'b'),
      `const r: S3 = g(k); ${READ}`,
    ],
    [
      'a list with no type',
      '',
      `${result('S2', 'b')}function w(a: f32): S3 { return 'c'; }\n`,
      `const g = [s, w]; const i = i32(k) - 2; const r: S3 = g[i](k); ${READ}`,
    ],
    [
      'two results of one function',
      'function pick(k: f32) { if (k > 1.) { return s; } return w; }',
      `${result('S2', 'b')}function w(a: f32): S3 { return 'c'; }\n`,
      `const r: S3 = pick(k)(k); ${READ}`,
    ],
  ])('takes %s that is handed to a function or held in a list', (_, declared, made, body) => {
    runs(program(`${made}${declared}`, body));
  });
});

const SHARED = new Set(['an assignment', 'an element']);
const IS_C = "return r === 'c' ? 3. : 1.;";
const noMember = (value: string, from: string, to: string): string =>
  `typeshade TS8003: "${value}" is ${from}, and a place of ${to} holds one of its members. ` +
  `Write a member as a string.`;

describe('a function type of a set whose members have another index', () => {
  for (const [narrow, other] of [
    ['AC', 'a'],
    ['BC', 'b'],
  ] as const) {
    const returns = both(
      (n) => `function ${n}(a: f32): ${narrow} { return a > 2. ? 'c' : '${other}'; }`,
    );
    for (const [position, declare] of POSITIONS) {
      it.each(PICKS)(`takes a parameter of ${narrow} in ${position}: %s`, (_, pick) => {
        const made = `type X = (k: ${narrow}) => f32;\nfunction z(k: ${narrow}): f32 { return 9.; }\n${PARAMETER}`;
        for (const from of [pick, 'h']) {
          const held = from === 'h' ? `const h = ${pick}; ` : '';
          const declared = declare(from).replace(/(function pf\(\): X \{ )/, `$1${held}`);
          runs(
            program(`${made}${declared}`, `const v = pf(); return v('c') * 10. + v('${other}');`),
          );
          const refused = bothHalves(
            program(`${made}${declared}`, `const v = pf(); const c: ${narrow} = 'c'; return v(c);`),
          );
          const said = [noMember('c', TEXT[narrow]!, TEXT['S3']!)];
          expect(refused).toMatchObject({ compiler: said, editor: said });
        }
      });

      it.each(PICKS)(`gives a result of ${narrow} in ${position}: %s`, (_, pick) => {
        const made = `type X = (a: f32) => S3;\nfunction z(a: f32): S3 { return 'a'; }\n${returns}`;
        const source = program(
          `${made}${declare(pick)}`,
          `const v = pf(); const r = v(k); ${IS_C}`,
        );
        if (SHARED.has(position)) bothSay(source, notYet(TEXT[narrow]!, TEXT['S3']!));
        else runs(source);
      });
    }

    it(`refuses a result of ${narrow} at a place of the wider set`, () => {
      const made = `${returns}function pf(): (a: f32) => S3 { return s; }`;
      bothSay(
        program(made, `const r: S3 = pf()(k); ${READ}`),
        noMember('pf()(k)', TEXT[narrow]!, TEXT['S3']!),
      );
    });

    it(`refuses a parameter of ${narrow} with a lifted result`, () => {
      const type = `type X = (k: ${narrow}) => f32 | undefined;`;
      bothSay(
        program(`${type}\n${PARAMETER}function pf(): X { return s; }`, "return pf()('c') ?? 0.;"),
        notYet(`(p1: ${TEXT['S3']!}) => f32`, `(p1: ${TEXT[narrow]!}) => f32 | undefined`),
      );
    });

    it.each([
      ['given', 'return s;'],
      ['held', 'const h = s; return h;'],
      ['chosen', 'const h = 1. > 0. ? s : s2; return h;'],
    ])(`drops the arguments that a function of ${narrow} does not take: %s`, (_, body) => {
      const type = `type X = (k: ${narrow}, b: f32) => f32;`;
      const made = `${type}\n${PARAMETER}function pf(): X { ${body} }`;
      runs(program(made, "return pf()('c', 1.);"));
    });

    it(`takes a function of ${narrow} that is handed to a parameter`, () => {
      const parameter = `function u(q: (k: ${narrow}, b?: f32) => f32): f32 { return q('c') + q('${other}', 1.); }`;
      runs(program(`${PARAMETER}${parameter}`, 'return u(s);'));
      const fewer = `function u(q: (k: ${narrow}, b: f32) => f32): f32 { return q('c', 1.); }`;
      runs(program(`${PARAMETER}${fewer}`, 'const h = s; return u(s) + u(h);'));
      const result = `function u(q: (a: f32) => S3, k: f32): f32 { const r = q(k); ${IS_C} }`;
      runs(program(`${returns}${result}`, 'const h = s; return u(s, k) + u(h, k) * 10.;'));
    });

    it(`takes a result of ${narrow} where both types write the same members`, () => {
      const made = `${returns}function pf(): (a: f32) => ${narrow} | undefined { return s; }`;
      runs(program(made, `const d: ${narrow} = 'c'; const r = pf()(k) ?? d; ${IS_C}`));
    });
  }

  it.each([
    [
      'that a function gives',
      'function gg(): (k: S3) => f32 { return s; }\nfunction pf(): () => (k: AC) => f32 { return gg; }',
      "return pf()()('c');",
    ],
    [
      'that a held function gives',
      'function gg(): (k: S3) => f32 { return s; }\nfunction pf(): () => (k: AC) => f32 { const h = gg; return h; }',
      "return pf()()('c');",
    ],
    [
      'that a parameter gives',
      "function gg(): (k: S3) => f32 { return s; }\nfunction u(q: () => (k: AC) => f32): f32 { return q()('c'); }",
      'return u(gg);',
    ],
    [
      'that a function takes',
      "function tk(g: (k: AC) => f32): f32 { return g('c'); }",
      'const h: (g: (k: S3) => f32) => f32 = (g) => tk(g); return h(s);',
    ],
    [
      'by a key',
      "function gg(a: S3): (k: S3) => f32 { return a === 'c' ? s : s2; }\nfunction pf(): (a: AC) => (k: AC) => f32 { return gg; }",
      "return pf()('c')('c');",
    ],
    [
      'that holds a function of its own type',
      `function n(k: AC): f32 { return k === 'c' ? 5. : 6.; }
function mk(p: (k: AC) => f32, z: f32): (k: S3) => f32 { return (q: S3) => p('c') + z + s(q); }
function pf(k: f32): (k: AC) => f32 { let r: (k: AC) => f32 = n; for (let i = 0; i < 2; i++) { const h = mk(r, k); r = h; } return r; }`,
      "return pf(k)('a');",
    ],
    [
      'that writes what it captures',
      '',
      "let n = 0.; const h = (q: S3) => { n += 1.; return s(q) + n; }; const g: (k: AC) => f32 = h; const r = g('c'); return r * 10. + n + h('b');",
    ],
  ])('takes a function %s', (_, declared, body) => {
    runs(program(`${PARAMETER}${declared}`, body));
  });

  it('takes the one function that a constant condition chooses', () => {
    const made = "function n(a: f32): AC { return 'c'; }\nfunction w(a: f32): S3 { return 'b'; }\n";
    for (const [choice, member] of [
      ['1. > 0. ? n : w', 'c'],
      ['1. < 0. ? w : n', 'c'],
      ['1. < 0. ? n : w', 'b'],
    ] as const) {
      runs(
        program(made, `const g = ${choice}; const r = g(k); return r === '${member}' ? 3. : 1.;`),
      );
    }
    bothSay(
      program(made, `const g = k > 1. ? n : w; const r = g(k); ${IS_C}`),
      notYet(TEXT['AC']!, TEXT['S3']!),
    );
  });

  it('says one sentence for a result that it refuses', () => {
    const made = "function n(a: f32): AC { return 'c'; }\nfunction w(a: f32): S3 { return 'b'; }\n";
    const said = [notYet(TEXT['AC']!, TEXT['S3']!)];
    const source = program(made, `const g = k > 1. ? n : w; const r = g(k); ${IS_C}`);
    expect(bothHalves(source)).toMatchObject({ compiler: said, editor: said });
  });

  it('refuses a lift of a held function whose result has another index', () => {
    const made =
      "function n(a: f32): AC { return 'c'; }\n" +
      'function pf(): (a: f32) => S3 | undefined { const g: (a: f32) => S3 = n; return g; }';
    bothSay(
      program(made, `const r: S3 = pf()(k) ?? 'a'; ${READ}`),
      notYet(TEXT['AC']!, TEXT['S3']!),
    );
  });

  it.each([
    [
      'a static method',
      "class C { static s(a: f32): AC { return 'c'; } }\nfunction pf(): X { return C.s; }",
    ],
    [
      'a method',
      "class C { s(a: f32): AC { return 'c'; } }\nfunction pf(): X { const c = new C(); return c.s; }",
    ],
  ])('gives a result of %s in its own set', (_, declared) => {
    const made = `type X = (a: f32) => S3;\n${declared}`;
    runs(program(made, `const r = pf()(k); ${IS_C}`));
    bothSay(
      program(made, `const r: S3 = pf()(k); ${READ}`),
      noMember('pf()(k)', TEXT['AC']!, TEXT['S3']!),
    );
  });

  it('takes a parameter of a method, also with fewer parameters', () => {
    const made = `${PARAMETER}class C { static m(k: S3): f32 { return s(k); } }
function pf(): (k: AC) => f32 { return C.m; }
function pg(): (k: AC, b: f32) => f32 { return C.m; }`;
    runs(program(made, "return pf()('c') * 10. + pg()('a', 1.) + (pf() === C.m ? 100. : 0.);"));
  });

  it.each([
    ['an arrow function in a field', 'B', 'new B((k: S3) => s(k))', 'q.g'],
    ['a method in a field', 'B', 'new B(C.m)', 'q.g'],
    ['an arrow function in an optional', 'X | undefined', '(k: S3) => s(k)', '(q ?? z)'],
    ['a method in an optional', 'X | undefined', 'C.m', '(q ?? z)'],
  ])('reads a written member in the set of a function that a later body makes: %s', (...row) => {
    const [, type, given, held] = row;
    const made = `${PARAMETER}type X = (k: AC) => f32;
class C { static m(k: S3): f32 { return s(k); } }
class B { g: X; constructor(g: X) { this.g = g; } }
function z(k: AC): f32 { return 9.; }
function u(q: ${type}): f32 { const g = ${held}; return g('c') * 10. + g('a'); }`;
    runs(program(made, `return u(${given});`));
  });

  it('refuses a constant of the file with fewer parameters', () => {
    bothSay(
      program(`${PARAMETER}const g: (k: AC, b: f32) => f32 = s;`, "return g('c', 1.);"),
      notYet(`(p1: ${TEXT['S3']!}) => f32`, `(p1: ${TEXT['AC']!}, p2: f32) => f32`),
    );
  });

  it('refuses the function of an array method', () => {
    bothSay(
      program(PARAMETER, "const l: array<AC, 2> = ['c', 'c']; const m = l.map(s); return m[0];"),
      notYet(TEXT['AC']!, TEXT['S3']!),
    );
  });

  it.each(['l.map((q: S3) => 2.)', 'l.map(one)'])('takes %s, which reads no member', (mapped) => {
    const made = 'function one(q: S3): f32 { return 4.; }';
    runs(program(made, `const l: array<AC, 2> = ['c', 'c']; const m = ${mapped}; return m[0];`));
  });

  it('refuses the member of a union', () => {
    bothSay(
      program(
        "function s(a: f32): AC | f32 { const c: AC = 'c'; return c; }",
        'const g: (a: f32) => S3 | f32 = s; return 1.;',
      ),
      notYet(`(p1: f32) => ${TEXT['AC']!} | f32`, `(p1: f32) => ${TEXT['S3']!} | f32`),
    );
  });
});

describe('a set in a value', () => {
  it.each([
    [
      'an optional',
      "const c: AC = 'c'; const n: AC | undefined = k > 1. ? c : undefined; const q: S3 | undefined = n;",
      `(${TEXT['AC']!}) | undefined`,
      `(${TEXT['S3']!}) | undefined`,
    ],
    [
      'a value into an optional',
      "const c: AC = 'c'; const q: S3 | undefined = c;",
      TEXT['AC']!,
      TEXT['S3']!,
    ],
  ])('of another index is refused in %s', (_, body, from, to) => {
    bothSay(program('', `${body} return q === 'c' ? 1. : 2.;`), notYet(from, to));
  });
});

describe('a number is no member of a set', () => {
  it.each([
    [
      'a u32 with fewer parameters',
      'function s(a: u32): u32 { return a + u32(1); }\nfunction pf(): (a: u32, b: f32) => u32 { return s; }',
      'return f32(pf()(u32(3), 1.));',
    ],
    [
      'a u32 lifted into an optional',
      'function s(a: u32): u32 { return a + u32(1); }\nfunction pf(): (a: u32) => u32 | undefined { return s; }',
      'const d: u32 = u32(9); return f32(pf()(u32(3)) ?? d);',
    ],
    [
      'an enum',
      'enum E { A, B }\nfunction s(a: E): E { return a === E.A ? E.B : E.A; }\nfunction pf(): (a: E, b: f32) => E { return s; }',
      'return pf()(E.A, 1.) === E.B ? 5. : 6.;',
    ],
    [
      'a union of numbers',
      'function s(a: 0 | 1): 0 | 1 { return a === 0 ? 1 : 0; }\nfunction pf(): (a: 0 | 1, b: f32) => 0 | 1 { return s; }',
      'return f32(pf()(0, 1.));',
    ],
  ])('%s', (_, declared, body) => {
    runs(program(declared, body));
  });
});

const ABSENT = `function p(a: f32): f32 | null { return null; }
function q(a: f32): f32 | undefined { return undefined; }
`;
const ASK = 'return r === null ? 3. : r === undefined ? 2. : 1.;';

describe('functions with null and undefined results', () => {
  it.each([
    ['a choice in a const', '', `const g = k > 5. ? p : q; const r = g(k); ${ASK}`],
    ['a choice that is called', '', `const r = (k > 5. ? p : q)(k); ${ASK}`],
    ['a list', '', `const l = [p, q]; const i = i32(k) - 2; const r = l[i](k); ${ASK}`],
    [
      'two results',
      'function g(k: f32) { if (k > 5.) { return p; } return q; }',
      `const r = g(k)(k); ${ASK}`,
    ],
    [
      'a wider type',
      'function g(): (a: f32) => f32 | null | undefined { return q; }',
      `const r = g()(k); ${ASK}`,
    ],
  ])('keep both in %s', (_, declared, body) => {
    runs(program(`${ABSENT}${declared}`, body));
  });

  it.each(['return p;', 'const h = p; return h;'])('are not taken for one another: %s', (body) => {
    const source = program(
      `${ABSENT}function g(): (a: f32) => f32 | undefined { ${body} }`,
      `const r = g()(k); return r === undefined ? 2. : 1.;`,
    );
    const halves = bothHalves(source);
    expect(halves.compiler.join()).toContain('TS8003');
    expect(halves.editor.length).toBeGreaterThan(0);
  });

  it('takes the choice in both halves', () => {
    expect(
      bothTake(program(ABSENT, `const g = k > 5. ? p : q; const r = g(k); ${ASK}`)).editor,
    ).toEqual([]);
  });
});
