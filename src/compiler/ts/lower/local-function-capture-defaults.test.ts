import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const inside = (body: string): string =>
  `"use typeshade"\nexport function g(x: f32): f32 {\n  ${body}\n}\n`;

describe('a default of a local function that captures a local (OD-13, surface §14)', () => {
  const forms: readonly (readonly [string, string])[] = [
    ['an arrow', 'const k = x + 1.; const f = (a: f32, b: f32 = 2.): f32 => a + b + k;'],
    [
      'a declaration',
      'const k = x + 1.; function f(a: f32, b: f32 = 2.): f32 { return a + b + k; }',
    ],
    [
      'a function nested in a local function',
      'const k = x + 1.; function o(): f32 { function f(a: f32, b: f32 = 2.): f32 { return a + b + k; } return f(x); }',
    ],
  ];

  for (const [form, declaration] of forms) {
    it(`fills the default of ${form} where the call omits it`, () => {
      const call = form.startsWith('a function nested') ? 'return o();' : 'return f(x);';
      const h = bothTake(inside(`${declaration} ${call}`));
      expect(h.result.eval('g', [1])).toBe(1 + 2 + 2);
    });

    it(`keeps the argument that a call writes over the default of ${form}`, () => {
      if (form.startsWith('a function nested')) return;
      const h = bothTake(inside(`${declaration} return f(x, 5.);`));
      expect(h.result.eval('g', [1])).toBe(1 + 5 + 2);
    });
  }

  it('fills the default of the only parameter of a capturing arrow', () => {
    const h = bothTake(
      inside('const k = x + 1.; const f = (a: f32 = 2.): f32 => a + k; return f();'),
    );
    expect(h.result.eval('g', [1])).toBe(4);
  });

  it('fills the absent value of an optional parameter of a capturing function', () => {
    const h = bothTake(
      inside(
        'const k = x + 1.; function f(a: f32, b?: f32): f32 { return a + (b ?? 7.) + k; } return f(x);',
      ),
    );
    expect(h.result.eval('g', [1])).toBe(1 + 7 + 2);
  });
});
