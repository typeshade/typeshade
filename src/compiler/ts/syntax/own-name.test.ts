// Verifies: Rule 8.17, Rule 8.18
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;
const TYPE = '(n: i32) => i32';
const TAKES = `function ap(f: ${TYPE}, n: i32): i32 { return f(n); }\n`;
const FILE = 'function q(n: i32): i32 { return 100; }\n';

const UNKNOWN = 'Unknown identifier "q".';
const VALUE =
  '"q" is a function, and a shader has no function values: nothing at run time can hold one, ' +
  'return one or choose between two. Call it where its value is needed, "q(...)", or hand it to ' +
  'a parameter that takes a function (Rule 8.18).';
const noFunctionFor = (what: string): string =>
  `"q" is no function this file declares, and ${what} takes one: hand over one the file ` +
  'declares, or write an arrow function that calls it here, "(…) => q(…)".';

const BESIDE: readonly (readonly [string, string])[] = [
  ['a function', FILE],
  ['an arrow function', 'const q = (n: i32): i32 => 100;\n'],
  ['a name of another function', 'function z(n: i32): i32 { return 100; }\nconst q = z;\n'],
  ['a generic function', 'function q<T>(n: T): i32 { return 100; }\n'],
];

describe('the own name of a function expression never reads the function of the file (#3147)', () => {
  for (const [beside, top] of BESIDE) {
    it.each([
      ['an alias', 'const k = q; return n <= 0 ? 1 : k(n - 1);'],
      ['an alias with a type', `const k: ${TYPE} = q; return n <= 0 ? 1 : k(n - 1);`],
      ['a choice', 'const k = n > 5 ? q : z2; return n <= 0 ? 1 : k(n - 1);'],
    ])(`%s, beside ${beside}`, (_name, body) => {
      const source = program(
        `${top}function z2(n: i32): i32 { return 1; }\nconst h = function q(n: i32): i32 { ${body} };\nexport function g(x: i32): i32 { return h(2) + x; }`,
      );
      bothRefuse(source, 'TS8099', VALUE);
    });
  }

  it('an alias, with no such name in the file', () => {
    bothRefuse(
      program(
        'const h = function q(n: i32): i32 { const k = q; return n <= 0 ? 1 : k(n - 1); };\nexport function g(x: i32): i32 { return h(2) + x; }',
      ),
      'TS8022',
      UNKNOWN,
    );
  });

  it('an alias, inside a function whose variable of that name holds a function', () => {
    bothRefuse(
      program(
        `function z(n: i32): i32 { return 100; }\nexport function g(x: i32): i32 { const q: ${TYPE} = z; const h = function q(n: i32): i32 { const k = q; return n <= 0 ? 1 : k(n - 1); }; return h(2) + q(x); }`,
      ),
      'TS8022',
      UNKNOWN,
    );
  });

  it.each([
    ['a function that takes one', 'return n <= 0 ? 1 : ap(q, n - 1);', '"f" of "ap"'],
    [
      'an array method',
      'if (n <= 0) { return 1; } const a: array<i32, 2> = [n - 1, 0]; return a.map(q)[0];',
      '"a.map"',
    ],
  ])('handed to %s', (_name, body, what) => {
    bothRefuse(
      program(
        `${FILE}${TAKES}const h = function q(n: i32): i32 { ${body} };\nexport function g(x: i32): i32 { return h(2) + x; }`,
      ),
      'TS8003',
      noFunctionFor(what),
    );
  });

  it.each([
    ['a parameter', '(q: i32): i32 { return q * 2; }'],
    ['a local value', '(n: i32): i32 { const q = n * 2; return q; }'],
    [
      'a local function',
      '(n: i32): i32 { const q = (m: i32): i32 => m; const k = q; return k(n) + q(n); }',
    ],
  ])('and %s of that name inside it is read', (_name, rest) => {
    takesAsTypeScript(
      program(
        `${FILE}const h = function q${rest};\nexport function g(x: i32): i32 { return h(x) + q(1); }`,
      ),
      'g',
      [2],
      104,
    );
  });

  it.each([
    ['of the file', '', 'const q = F;'],
    ['of the file, with a type', '', `const q: ${TYPE} = F;`],
    ['of a function', 'const q = F;', FILE],
    ['of a function, with a type', `const q: ${TYPE} = F;`, FILE],
  ])('an alias where the variable %s has the same name', (_name, local, top) => {
    const f = 'function q(n: i32): i32 { const k = q; return n <= 1 ? 1 : n * k(n - 1); }';
    takesAsTypeScript(
      program(
        `${top.replace('F;', `${f};`)}\nexport function g(x: i32): i32 { ${local.replace('F;', `${f};`)} return q(x); }`,
      ),
      'g',
      [5],
      120,
    );
  });
});

const NAMED = 'function q(n: i32): i32 { return n <= 1 ? 1 : n * q(n - 1); }';
const ARROW = '((n: i32): i32 => (n <= 1 ? 1 : n * q(n - 1)))';

describe('a function that calls itself keeps its name under a claim (#3173)', () => {
  for (const [shape, f] of [
    ['a function expression', NAMED],
    ['an arrow function', ARROW],
  ] as const) {
    it.each([
      ['no claim', `const q = ${f};`],
      ['parentheses', `const q = (${f});`],
      ['satisfies', `const q = ${f} satisfies ${TYPE};`],
      ['as', `const q = ${f} as ${TYPE};`],
      ['a type assertion', `const q = <${TYPE}>${f};`],
      ['as, twice', `const q = ${f} as unknown as ${TYPE};`],
      ['a non-null assertion', `const q = (${f})!;`],
      ['a type on the const', `const q: ${TYPE} = ${f};`],
    ])(`${shape} under %s`, (_name, held) => {
      for (const top of ['', FILE]) {
        const source = program(`${top}export function g(x: i32): i32 { ${held} return q(x); }`);
        const { result } = takesAsTypeScript(source, 'g', [5], 120);
        expect(result.wgsl).toMatch(/fn g_q/);
      }
    });
  }

  it.each([
    ['parentheses', `const q = (${NAMED});`],
    ['satisfies', `const q = ${NAMED} satisfies ${TYPE};`],
  ])('at the top of the file under %s', (_name, held) => {
    takesAsTypeScript(
      program(`${held}\nexport function g(x: i32): i32 { return q(x); }`),
      'g',
      [5],
      120,
    );
  });

  it('takes the types of its parameters from the claim', () => {
    takesAsTypeScript(
      program(
        `export function g(x: i32): i32 { const q = function q(n): i32 { return n <= 1 ? 1 : n * q(n - 1); } satisfies ${TYPE}; return q(x); }`,
      ),
      'g',
      [5],
      120,
    );
  });

  it.each([
    ['with a type', `let q: ${TYPE} = function q(n: i32): i32 { return n + 1; };`],
    ['under as', `let q = function q(n: i32): i32 { return n + 1; } as ${TYPE};`],
  ])('leaves a let that holds a named function %s as a value', (_name, held) => {
    takesAsTypeScript(
      program(
        `${FILE}export function g(x: i32): i32 { ${held} const a = q(x); q = (n: i32): i32 => n * 2; return a + q(x); }`,
      ),
      'g',
      [5],
      16,
    );
  });

  it.each([
    ['a function expression', 'function q(n: i32): i32 { const s: P = { q: n }; return s.q * 2; }'],
    ['an arrow function', '(n) => { const s: P = { q: n }; return s.q * 2; }'],
  ])('leaves a let as a value where %s writes a field of its name', (_name, f) => {
    takesAsTypeScript(
      program(
        `interface P { q: i32 }\nfunction z(n: i32): i32 { return 3; }\nexport function g(x: i32): i32 { let q: ${TYPE} = ${f}; const a = q(x); q = z; return a + q(x); }`,
      ),
      'g',
      [5],
      13,
    );
  });

  it('is refused where the claim gives another type', () => {
    bothRefuse(
      program(
        `export function g(x: i32): i32 { const q = ${NAMED} as (n: f32) => f32; return i32(q(f32(x))); }`,
      ),
      'TS8003',
      '"n" is written i32, and "(p1: f32) => f32" passes f32.',
    );
  });
});
