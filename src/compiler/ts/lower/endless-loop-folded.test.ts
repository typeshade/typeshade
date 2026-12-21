import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string =>
  `"use typeshade";\nexport function f(x: f32): f32 { ${body} }\n`;

const CLOSES = /\n {2}return 0\.0;\n\}/;

describe('a loop whose exit a constant removes still ends in a return (Rules 12.6, 13.3, OD-13)', () => {
  it.each([
    ['a return under if (false)', 'while (true) { if (false) { return x; } } return 0.;'],
    ['a break under if (false)', 'while (true) { if (false) { break; } } return 0.;'],
    [
      'a break under a false constant',
      'const c = false; while (true) { if (c) { break; } } return 0.;',
    ],
    ['a break under a false comparison', 'while (true) { if (1. > 2.) { break; } } return 0.;'],
    [
      'a break in the arm of a true constant',
      'while (true) { if (true) { x = x + 1.; } else { break; } } return x;',
    ],
    [
      'a counted loop with a false break',
      'for (let i = 0; true; i++) { if (false) { break; } } return x;',
    ],
  ])('takes %s that a return follows', (_name, body) => {
    bothTake(program(body));
  });

  it.each([
    ['a return under if (false)', 'while (true) { if (false) { return x; } }'],
    ['a return under a false constant', 'const c = false; while (true) { if (c) { return x; } }'],
    ['a return under a false comparison', 'while (true) { if (1. > 2.) { return x; } }'],
  ])('takes %s with no return after it, and the emit adds one', (_name, body) => {
    const halves = bothTake(program(body));
    expect(halves.result.wgsl).toMatch(CLOSES);
  });
});
