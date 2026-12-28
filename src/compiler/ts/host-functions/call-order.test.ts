// Verifies: Rule 6.12, Rule 7.9

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const D = `"use typeshade";
declare function h(x: f32): f32;
`;

const textsOf = (decls: string, value: string): readonly string[] => {
  const { result } = bothTake(
    `${D}${decls}
@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(${value}); }
`,
    { allowedWarnings: ['Backend emit failed: the module needs host symbols'] },
  );
  return [result.wgsl!, result.glsl!.fragment];
};

const count = (text: string, call: string): number => text.split(call).length - 1;

const inOrder = (text: string, calls: readonly string[]): boolean => {
  const at = calls.map((c) => text.indexOf(c));
  return at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1]!));
};

describe('a default that calls a host function runs at each call that takes it', () => {
  const rows: readonly (readonly [string, string, string])[] = [
    ['a function', 'function g(a: f32 = h(5.)): f32 { return a; }', 'g() + g()'],
    [
      'a call with undefined',
      'function g(a: f32 = h(5.)): f32 { return a; }',
      'g(undefined) + g(undefined)',
    ],
    [
      'a call with an optional value',
      'function g(a: f32 = h(5.)): f32 { return a; }\nfunction m(v: f32 | undefined): f32 { return g(v) + g(v); }',
      'm(undefined)',
    ],
    [
      'a constructor',
      'class C { a: f32; constructor(z: f32 = h(5.)) { this.a = z; } }',
      'new C().a + new C().a',
    ],
    [
      'a method',
      'class C { a: f32 = 1.; m(z: f32 = h(5.)): f32 { return z + this.a; } }',
      'new C().m() + new C().m()',
    ],
    ['an arrow', 'const g = (a: f32 = h(5.)): f32 => a;', 'g() + g()'],
    ['a generic function', 'function g<T>(x: T, a: f32 = h(5.)): f32 { return a; }', 'g(1) + g(2)'],
  ];
  for (const [name, decls, value] of rows) {
    it(`in ${name}, on both targets`, () => {
      for (const text of textsOf(decls, value)) expect(count(text, 'h(5.0)')).toBe(2);
    });
  }

  it('through a helper that the default calls', () => {
    const decls =
      'function k(): f32 { return h(5.); }\nfunction g(a: f32 = k()): f32 { return a; }';
    for (const text of textsOf(decls, 'g() + g()')) expect(count(text, '= k();')).toBe(2);
  });

  it('for a module function that writes, too', () => {
    const decls = `let n = 0.;
function w(): f32 { n += 1.; return n; }
function g(a: f32 = w()): f32 { return a; }`;
    for (const text of textsOf(decls, 'g() + g() + h(n)')) expect(count(text, '= w();')).toBe(2);
  });
});

describe('the initializers of an object literal run in the order they are written', () => {
  const P = 'interface P { a: f32; k: f32; }\n';
  const written = ['h(1.0)', 'h(2.0)'];
  const rows: readonly (readonly [string, string])[] = [
    ['of a struct', `${P}function g(): f32 { const p: P = { k: h(1.), a: h(2.) }; return p.a; }`],
    [
      'of a Record',
      `function g(): f32 { const p: Record<'a' | 'k', f32> = { k: h(1.), a: h(2.) }; return p.a; }`,
    ],
    [
      'of a class',
      `class C { a: f32; k: f32; }\nfunction g(): f32 { const p: C = { k: h(1.), a: h(2.) }; return p.a; }`,
    ],
    [
      'after a spread',
      `${P}function g(): f32 { const r: P = { a: 1., k: 2. }; const p: P = { ...r, k: h(1.) }; return p.a + h(2.); }`,
    ],
  ];
  for (const [name, decls] of rows) {
    it(`${name}, on both targets`, () => {
      for (const text of textsOf(decls, 'g()')) expect(inOrder(text, written)).toBe(true);
    });
  }

  it('in a literal inside a literal', () => {
    const decls = `${P}interface Q { p: P; z: f32; }
function g(): f32 { const q: Q = { z: h(1.), p: { k: h(2.), a: h(3.) } }; return q.z; }`;
    for (const text of textsOf(decls, 'g()'))
      expect(inOrder(text, ['h(1.0)', 'h(2.0)', 'h(3.0)'])).toBe(true);
  });

  it('when one writes a value that another reads', () => {
    const decls = `${P}let n = 1.;
function w(q: f32): f32 { n = n * q; return n; }
function g(): f32 { const p: P = { k: w(2.), a: n + 3. }; return p.a * 10. + p.k; }`;
    for (const text of textsOf(decls, 'g() + h(n)'))
      expect(inOrder(text, ['w(2.0)', '+ 3.0'])).toBe(true);
  });
});

describe('a host call writes nothing that the module declares', () => {
  it('leaves a read of a local and of a module variable in place, on both targets', () => {
    const decls = `let n = 3.;
function g(): f32 { let p: f32 = 1.; p = p * 2. + n + h(5.); n = p; return p; }`;
    for (const text of textsOf(decls, 'g()'))
      expect(text).toContain('p = (((p * 2.0) + n) + _seq0);');
  });

  it('holds a read of a host global before the call, on both targets', () => {
    const decls = 'declare const u_n: extern<f32>;\nfunction g(): f32 { return u_n + h(5.); }';
    for (const text of textsOf(decls, 'g()'))
      expect(inOrder(text, ['_seq0 = u_n;', '_seq1 = h(5.0);', '(_seq0 + _seq1)'])).toBe(true);
  });
});
