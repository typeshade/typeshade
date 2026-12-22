import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const SENTENCE = 'The default for "a" is i32, and the parameter is f32.';

const program = (body: string, pre = ''): string =>
  `"use typeshade";\n${pre}export function g(x: f32, k: i32): f32 { ${body} }\n`;

describe('the default of a local function has the type of its parameter (Rules 12.4, 12.7, OD-13)', () => {
  it.each([
    ['a local', 'const n: i32 = 1; const f = (a: f32 = n): f32 => a; return f(3.);'],
    ['a parameter of the enclosing function', 'const f = (a: f32 = k): f32 => a; return f(3.);'],
    [
      'an expression over a local',
      'const n: i32 = 1; const f = (a: f32 = n + 1): f32 => a; return f(3.);',
    ],
    [
      'a local declared after the function',
      'const f = (a: f32 = n): f32 => a; const n: i32 = 1; return f(3.);',
    ],
    [
      'a function declaration',
      'const n: i32 = 1; function f(a: f32 = n): f32 { return a; } return f(3.);',
    ],
  ])('refuses %s when no call omits the argument, in both halves', (_name, body) => {
    bothRefuse(program(body), 'TS8003', SENTENCE);
  });

  it('refuses a module constant with the same sentence, as before', () => {
    bothRefuse(
      program('const f = (a: f32 = N): f32 => a; return f(3.);', 'const N: i32 = 2;\n'),
      'TS8003',
      SENTENCE,
    );
  });

  it.each([
    [
      'a local of the parameter type',
      'const n: f32 = 1.; const f = (a: f32 = n): f32 => a; return f(3.);',
    ],
    [
      'an integer parameter',
      'const n: i32 = 1; const f = (a: i32 = n): f32 => f32(a); return f(3);',
    ],
    ['a literal', 'const f = (a: f32 = 1): f32 => a; return f(3.);'],
  ])('takes %s', (_name, body) => {
    bothTake(program(body));
  });
});
