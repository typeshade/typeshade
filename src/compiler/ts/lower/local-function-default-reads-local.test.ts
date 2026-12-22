import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const inside = (body: string): string =>
  `"use typeshade"\nexport function g(x: f32): f32 {\n  ${body}\n}\n`;

const sentence = (name: string, text: string): string =>
  `The default for "b" of "${name}" is "${text}", and a default of a local function is read in the ` +
  "module's scope, where it cannot read a local of the enclosing function: not supported yet. " +
  'Pass the argument at each call that omits "b".';

describe('a default of a local function that reads a local (OD-9, OD-13, surface §14)', () => {
  const k = 'const k = x + 1.; function f(a: f32, b: f32 = k): f32 { return a + b; }';
  const h =
    'function h(): f32 { return 1.; } function f(a: f32, b: f32 = h()): f32 { return a + b; }';

  it('compiles where every call passes the argument', () => {
    expect(bothTake(inside(`${k} return f(x, 3.);`)).result.eval('g', [1])).toBe(4);
    expect(bothTake(inside(`${h} return f(x, 3.);`)).result.eval('g', [1])).toBe(4);
  });

  it('compiles a default of a later constant where every call passes the argument', () => {
    const source = inside(
      'function f(a: f32, b: f32 = k2): f32 { return a + b; } const k2 = 1.; return f(x, 3.);',
    );
    expect(bothTake(source).result.eval('g', [1])).toBe(4);
  });

  it('refuses once, at the default, where a call omits it', () => {
    bothRefuse(inside(`${k} return f(x) + f(x);`), 'TS8099', sentence('f', 'k'));
    bothRefuse(inside(`${h} return f(x);`), 'TS8099', sentence('f', 'h()'));
  });
});
