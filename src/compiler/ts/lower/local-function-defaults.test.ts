import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';

const inside = (body: string): string =>
  `"use typeshade"\nexport function g(x: f32): f32 {\n  ${body}\n}\n`;

describe('the default of a parameter of a local function (OD-13, surface: a default is filled in at the call site)', () => {
  const forms: readonly (readonly [string, string])[] = [
    ['a local function declaration', 'function f(a: f32, b: f32 = 2.): f32 { return a + b; }'],
    ['a local arrow function', 'const f = (a: f32, b: f32 = 2.): f32 => a + b;'],
  ];

  for (const [form, declaration] of forms) {
    it(`fills the default of ${form} where the call omits it`, () => {
      const h = bothHalves(inside(`${declaration} return f(x);`));
      expect(h.compiler).toEqual([]);
      expect(h.editor).toEqual([]);
      expect(h.result.wgsl).toMatch(/f\w*\(x, 2\.0\)/);
    });

    it(`keeps the argument that the call writes over the default of ${form}`, () => {
      const h = bothHalves(inside(`${declaration} return f(x, 1.);`));
      expect(h.compiler).toEqual([]);
      expect(h.editor).toEqual([]);
      expect(h.result.wgsl).toMatch(/f\w*\(x, 1\.0\)/);
    });

    it(`refuses a default of ${form} that is not the type of its parameter`, () => {
      const wrong = declaration.replace('= 2.', '= true');
      const h = bothHalves(inside(`${wrong} return f(x);`));
      const sentence = 'typeshade TS8003: The default for "b" is bool, and the parameter is f32.';
      expect(h.compiler).toContain(sentence);
      expect(h.editor).toContain(sentence);
    });
  }

  it('counts a default as optional in the sentence of a call that is too short', () => {
    bothRefuse(
      inside('function f(a: f32, b: f32 = 2.): f32 { return a + b; } return f();'),
      'TS8019',
      '"f" takes 1 to 2 argument(s), got 0.',
    );
  });
});
