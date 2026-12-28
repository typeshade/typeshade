// Verifies: Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${body} }\n`;
const W = 'const W = vec2(8., 9.);\n';

describe('vector arithmetic that a pattern takes keeps its type in the editor (issue #3337)', () => {
  it.each([
    ['a list', W, 'const [a, b] = [W * 2., W * x]; return a.x + b.y;', 34],
    ['an object', W, 'const { a } = { a: (W + W) }; return a.y;', 18],
    [
      'a module pattern',
      `${W}const { p: a, q: [b] } = { p: W * 2., q: [W * 3.] };`,
      'return a.x + b.x;',
      40,
    ],
    ['parentheses', W, 'const { p: { y: a } } = { p: (W * 2.) } as const; return a;', 18],
    ['a whole source', `${W}const { yx: a } = W * 2.;`, 'return a.x;', 18],
  ])('in %s', (_, top, body, value) => {
    expect(bothTake(file(top, body)).result.eval('f', [2])).toBe(value);
  });
});
