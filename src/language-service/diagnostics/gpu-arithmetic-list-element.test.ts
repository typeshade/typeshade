import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const OPTIONAL =
  'function h(a?: array<vec3, 2>): vec3 { return a === undefined ? vec3(0.) : a[0]; }';
const PLAIN = 'function h(a: array<vec3, 2>): vec3 { return a[0]; }';

const use = (decl: string, call: string, use = 'const w = CALL; return w;'): string =>
  `"use typeshade";\n${decl}\nexport function k(v: vec3, q: vec3): vec3 { ${use.replace('CALL', call)} }\n`;

describe('a list of vector operations passed as an argument (Rules 12.7, 7.10)', () => {
  it.each([
    ['an optional parameter, bound to a const', OPTIONAL, 'h([v * 2., q])', undefined],
    ['an optional parameter, returned', OPTIONAL, 'h([v * 2., q])', 'return CALL;'],
    ['an optional parameter, two operations', OPTIONAL, 'h([v * 2., q * 3.])', undefined],
    ['a plain parameter, bound to a const', PLAIN, 'h([v * 2., q])', undefined],
  ])('is taken by both halves: %s', (_name, decl, call, shape) => {
    bothTake(use(decl, call, shape));
  });

  it('gives the one sentence of the element that is wrong, and no report on the right one', () => {
    bothRefuse(
      use(OPTIONAL, 'h([v * 2., 1.])'),
      'TS8003',
      'array<vec3, 2> element 1 must be vec3, got f32. There is no implicit conversion; cast it.',
    );
  });

  it('gives the one sentence of a list that is too short', () => {
    bothRefuse(use(OPTIONAL, 'h([v * 2.])'), 'TS8019', 'array<vec3, 2> takes 2 element(s), got 1.');
  });
});
