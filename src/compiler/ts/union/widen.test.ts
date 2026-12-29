import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const DECLARED = `"use typeshade";
type K = 'a' | 'b';
type A = K | f32;
type N = i32 | f32;
type O = f32 | undefined;
class C { v: f32 = 3.; }
function key(x: f32): K { return x > 1.5 ? 'b' : 'a'; }
function some(x: f32): A { if (x > 1.) { return key(x); } return x; }
function num(x: f32): N { return x; }
const named = (r: A | C | undefined): f32 =>
  typeof r === 'number' ? r + 10. : typeof r === 'string' ? 2. : r === undefined ? 1. : r.v;
`;

const program = (declared: string, body: string): string =>
  `${DECLARED}${declared}\nexport function f(x: f32): f32 { ${body} }\n`;

function runsAsTypeScript(declared: string, body: string): void {
  const source = program(declared, body);
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 1.25, 1.75, 2])
    expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}

describe('a union written in a union gives its members', () => {
  for (const [name, declared, body] of [
    [
      'first, last and beside undefined',
      `function m(x: f32): A | C | undefined { if (x > 1.9) { return undefined; } if (x > 1.6) { return new C(); } if (x > 1.) { return key(x); } return x; }
function w(x: f32): C | A { return x > 1. ? new C() : x; }`,
      'return named(m(x)) + 100. * named(w(x));',
    ],
    [
      'and a member of both once',
      'type B = boolean | f32; function m(x: f32): B | A { if (x > 1.8) { return true; } if (x > 1.) { return key(x); } return x; }',
      `const r = m(x); return typeof r === 'boolean' ? 1. : typeof r === 'string' ? 2. : r + 3.;`,
    ],
    [
      'through two names',
      `type L = A | C; type M = L | undefined; function m(x: f32): M { return x > 1. ? undefined : x; }`,
      'return named(m(x));',
    ],
  ] as const)
    it(name, () => runsAsTypeScript(declared, body));
});

describe('a value of a union goes into a union that holds its members', () => {
  for (const [name, declared, body] of [
    ['as an argument', '', 'return named(some(x));'],
    [
      'as a result, a field, a list element and an assigned value',
      `interface I { r: A | C }
function m(x: f32): A | C { return some(x); }`,
      'const o: I = { r: some(x) }; const l: array<A | C, 2> = [some(x), new C()]; let v: A | C = new C(); v = some(x); return named(m(x)) + named(o.r) + named(l[0]) + named(v);',
    ],
    [
      'with its members in another order',
      'type P = C | f32 | K; function m(x: f32): P { return some(x); }',
      'const r = m(x); return r instanceof C ? 1. : named(r);',
    ],
    [
      'with each absent state',
      `function o(x: f32): f32 | null | undefined { if (x > 1.8) { return null; } if (x > 1.) { return undefined; } return x; }
function n(x: f32): N | undefined { return x > 1. ? undefined : num(x); }
function m(x: f32): C | f32 | null | undefined { return o(x); }
function w(x: f32): C | N | undefined { return n(x); }`,
      `const r = m(x); const s = w(x); return (r === null ? 1. : r === undefined ? 4. : typeof r === 'number' ? r + 2. : 3.) + (s === undefined ? 10. : typeof s === 'number' ? 20. : 30.);`,
    ],
    [
      'and its producer runs once',
      'let count: f32 = 0.; function a(x: f32): A { count += 1.; return x; }',
      'return named(a(x)) + 100. * count;',
    ],
  ] as const)
    it(name, () => runsAsTypeScript(declared, body));
});

describe('a union that a test left with some members', () => {
  const made =
    'function m(x: f32): A | C { if (x > 1.8) { return new C(); } return some(x); }\nfunction n(x: f32): N | C { if (x > 1.8) { return new C(); } return num(x); }';
  for (const [name, declared, body] of [
    [
      'goes into the smaller union',
      'function q(r: A): f32 { return typeof r === "number" ? r + 10. : 2.; }',
      'const r = m(x); if (r instanceof C) { return 5.; } const s: A = r; return q(r) + q(s);',
    ],
    [
      'takes an operator that the members left take',
      '',
      `const r = n(x); if (r instanceof C) { return 9.; } return r + 1.;`,
    ],
    [
      'and compares with a literal after typeof',
      '',
      `const r = n(x); return typeof r === 'number' && r < 1. ? 1. : 2.;`,
    ],
    [
      'and not after a write',
      '',
      `let r: A | C = m(x); if (r instanceof C) { r = 4.; } return named(r);`,
    ],
  ] as const)
    it(name, () => runsAsTypeScript(`${made}\n${declared}`, body));
});

describe('a union that the wanted union cannot hold is refused', () => {
  it('when a member is missing', () => {
    bothRefuse(
      program('function m(x: f32): K | boolean { return some(x); }', 'return 1.;'),
      'TS8003',
      'Function "m" return type mismatch: declared "a" | "b" | bool, got "a" | "b" | f32.',
    );
  });

  it('when an absent state is missing', () => {
    bothRefuse(
      program(
        'function o(x: f32): A | undefined { return x > 1. ? undefined : x; }\nfunction m(x: f32): A | C { return o(x); }',
        'return named(m(x));',
      ),
      'TS8003',
      'Function "m" return type mismatch: declared "a" | "b" | f32 | C, got "a" | "b" | f32 | undefined.',
    );
  });

  it('where no statement can hold a producer that runs code', () => {
    bothRefuse(
      program(
        'let g: f32 = 0.; function mk(x: f32): N { g += 1.; return x; }\nfunction p(b: N | C = mk(2.5)): f32 { return named(b instanceof C ? b : undefined); }',
        'return p();',
      ),
      'TS8099',
      `"mk(2.5)" is read twice here, for its tag and its value, and runs once: take it in a const on a line of its own first, or, in a loop's condition, in a local the body assigns.`,
    );
  });
});
