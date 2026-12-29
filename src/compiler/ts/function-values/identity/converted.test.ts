// Verifies: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const BASE = `"use typeshade";
type S3 = 'a' | 'b' | 'c';
type S2 = 'a' | 'b';
type AC = 'a' | 'c';
type F = (a: f32) => f32;
type PC = (k: AC) => f32;
function f(a: f32): f32 { return a; }
function h(a: f32): f32 { return a + 1.; }
function df(a: f32, b: f32 = 2.): f32 { return a + b; }
function dh(a: f32, b: f32 = 3.): f32 { return a + b; }
function p(k: S3): f32 { return k === 'c' ? 3. : 1.; }
function q(k: S3): f32 { return k === 'c' ? 4. : 2.; }
function r2(a: f32): S2 { return 'b'; }
function w2(a: f32): S2 { return 'a'; }
function rc(a: f32): AC { return 'c'; }
function wc(a: f32): AC { return 'a'; }
`;

const program = (declared: string, body: string, conditions: readonly string[]): string =>
  `${BASE}${declared}\nexport function t(k: f32): f32 { ${body}\n  let n = 0.;\n${conditions
    .map((c, i) => `  if (${c}) { n += ${String(2 ** i)}.; }`)
    .join('\n')}\n  return n; }`;

function agrees(declared: string, body: string, conditions: readonly string[]): void {
  const source = program(declared, body, conditions);
  for (const k of [0.5, 3]) {
    takesAsTypeScript(source, 't', [k], typescriptValue(source, 't', [k]));
  }
}

const TYPES: readonly (readonly [string, string, string, string])[] = [
  ['an optional', 'F | undefined', 'f', 'h'],
  ['a type with null', 'F | null', 'f', 'h'],
  ['an optional result', '(a: f32) => f32 | undefined', 'f', 'h'],
  ['more parameters', '(a: f32, b: f32) => f32', 'f', 'h'],
  ['no defaulted parameter', '(a: f32) => f32', 'df', 'dh'],
  ['a narrower set', '(k: S2) => f32', 'p', 'q'],
  ['a set of other ids', '(k: AC) => f32', 'p', 'q'],
  ['an optional of a set of other ids', 'PC | undefined', 'p', 'q'],
  ['a set of other ids and more parameters', '(k: AC, b: f32) => f32', 'p', 'q'],
  ['a set of other ids and an optional parameter', '(k: AC, b?: f32) => f32', 'p', 'q'],
  ['a wider result', '(a: f32) => S3', 'r2', 'w2'],
  ['a wider result of other ids', '(a: f32) => S3', 'rc', 'wc'],
];

describe('a function keeps its identity in another function type', () => {
  it.each(TYPES)('%s', (_, type, one, other) => {
    const given = `const x: X = ${one}; const y: X = k > 1. ? ${one} : ${other};`;
    agrees(
      `type X = ${type};\nfunction pf(k: f32): X { return k > 1. ? ${one} : ${other}; }`,
      given,
      [`x === ${one}`, `x === ${other}`, 'x === y', 'x !== y', `pf(k) === ${one}`, 'pf(k) === y'],
    );
  });

  it.each(TYPES.filter(([, , one]) => one !== 'df'))(
    '%s, from a held value',
    (_, type, one, other) => {
      const held = `const c = k > 1. ? ${one} : ${other}; const d = ${one};`;
      agrees(`type X = ${type};`, `${held} const x: X = c; const y: X = d; const z: X = c;`, [
        `x === ${one}`,
        `x === ${other}`,
        'x === y',
        'x === z',
        'y !== z',
        'x === c',
        'd === y',
      ]);
    },
  );

  it('through a chain of types', () => {
    agrees(
      'type P2 = (k: S2) => f32;',
      `const c = k > 1. ? p : q; const x: P2 = c; const y: P2 | undefined = x;
  const z: P2 | null | undefined = y; const u: PC = c; const v: (k: AC, b: f32) => f32 = u;`,
      ['z === p', 'z === q', 'z === y', 'v === p', 'v === u', 'v !== q'],
    );
  });

  it('where null and undefined are apart', () => {
    agrees(
      `function un(k: f32): F | undefined { return k > 1. ? f : undefined; }
function nu(k: f32): F | null { return k > 1. ? f : null; }`,
      '',
      [
        'un(k) === nu(k)',
        'un(k) == nu(k)',
        'nu(k) === null',
        'nu(k) === undefined',
        'nu(k) == un(9.)',
      ],
    );
  });

  it.each(['f', 'k > 1. ? h : f'])('in an optional that a function returns: %s', (value) => {
    const declared = `function m2(): F | undefined { return f; }
function m3(k: f32): F | undefined { return ${value}; }`;
    agrees(declared, '', [
      'm2() === f',
      'm2() === undefined',
      'm2() === h',
      'm3(k) === f',
      'm3(k) !== undefined',
      'm3(k) === m2()',
    ]);
  });
});

describe('a function that a body makes stays unknown in another function type', () => {
  it.each(['(k: S2) => f32', '(k: AC) => f32', '(k: AC, b: f32) => f32'])('%s', (type) => {
    bothRefuse(
      program(`type X = ${type};`, 'const c = (x: S3) => k; const x: X = c; const y: X = c;', [
        'x === y',
      ]),
      'TS8002',
      `Cannot === (p1: "a" | "b" | "c") => f32: both sides may be the arrow function in "t", and ` +
        `JavaScript makes a new function each time "t" runs. Comparing two of those is not ` +
        `supported yet (change 0221). Compare with a function declared at the top of the file.`,
    );
  });
});

describe('a value that a function returns as an optional', () => {
  it('is written in the optional type', () => {
    const source = program('function m2(): F | undefined { return f; }', '', ['m2() === f']);
    const { result } = takesAsTypeScript(source, 't', [3], 1);
    const returned = /fn m2\w*\([^)]*\)[^{]*\{[^}]*\}/.exec(result.wgsl!)?.[0];
    expect(returned).toMatch(/_opt_\w+\(.*, true\)/);
  });
});
