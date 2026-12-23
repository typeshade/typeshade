// Verifies: Rule 5.1, Rule 5.3 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (float: string, body: string): string => {
  const vector = float === 'f64' ? 'vec2f64' : 'vec2';
  return `"use typeshade"
const BITS = 1 | 2;
class Held { v: ${float}; constructor(v: ${float}) { this.v = v; } }
function half(v: ${float}): ${float} { return v * 0.5; }
function first(v: ${vector}): ${float} { return v.x; }
export function t(x: ${float}): ${float} { ${body.replaceAll('FLOAT', float).replaceAll('VECTOR', vector)} }
`;
};

const integerTree = (text: string, float: string): string =>
  `"${text}" is an integer by its bit operator, and this position takes an ${float}.`;

const PLACES: readonly string[] = [
  'return x + (TREE);',
  'return x > 0. ? x : TREE;',
  'return TREE;',
  'const y: FLOAT = TREE; return y;',
  'return half(TREE);',
  'const held = new Held(TREE); return held.v;',
  'const v = VECTOR(TREE, x); return v.x;',
];

describe('an integer tree where a float is wanted (Rule 5.3)', () => {
  for (const float of ['f32', 'f64']) {
    it.each(PLACES)(`names ${float}() in "%s", which compiles`, (body) => {
      bothRefuse(
        program(float, body.replace('TREE', '5 | 0')),
        'TS8003',
        `${integerTree('5 | 0', float)} Write "${float}(5 | 0)" for the float value.`,
      );
      bothTake(program(float, body.replace('TREE', `${float}(5 | 0)`)));
    });

    it(`names no conversion whose value ${float} would read two ways`, () => {
      bothRefuse(
        program(float, 'return x + (3000000000 | 0);'),
        'TS8003',
        integerTree('3000000000 | 0', float),
      );
    });
  }

  it('says no type of a parameter that is no float', () => {
    bothRefuse(
      program('f64', 'return first(5 | 0);'),
      'TS8003',
      'Argument 1 of "first" type mismatch.',
    );
  });
});

describe('a conversion of an integer tree with two readings (Rule 5.1)', () => {
  for (const float of ['f32', 'f64']) {
    it(`${float}() names the conversion to the value that TypeScript reads`, () => {
      bothRefuse(
        program(float, `return ${float}(3000000000 | 0);`),
        'TS8003',
        `"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "${float}()" does not say which value it means. Write "i32(3000000000 | 0)" for the i32 value.`,
      );
      bothRefuse(
        program(float, `let a = 1 << 30; return ${float}(a + a);`),
        'TS8003',
        `The compiler cannot prove that the u32 bits and the TypeScript value of "a + a" agree, so the "${float}()" does not say which value it means. Write "i32(a + a)" for the i32 value.`,
      );
    });

    it(`${float}() takes the tree where the two readings agree`, () => {
      const taken = bothTake(program(float, `return ${float}(BITS) + ${float}(7 | 8);`)).result;
      expect(taken.eval('t', [0])).toBe(18);
      const chosen = bothTake(program(float, `return ${float}(i32(3000000000 | 0));`)).result;
      expect(chosen.eval('t', [0])).toBe(-1294967296);
    });
  }
});
