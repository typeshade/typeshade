import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { glslEs300Backend } from '../backends/glsl/backend.js';
import type { Backend } from '../backend.js';
import { emitExpr, type ParenMode } from '../emit.js';
import type { Expr } from '../ir/index.js';

const F32 = { kind: 'scalar', scalar: 'f32' } as const;
const TERMS = 200;

const sum = (terms: number): Expr => {
  let e: Expr = { op: 'lit', value: 1, type: F32 };
  for (let i = 1; i < terms; i++)
    e = { op: 'binop', bop: '+', a: e, b: { op: 'lit', value: 1, type: F32 }, type: F32 };
  return e;
};

const literalsSpelled = (terms: number, parens: ParenMode): number => {
  let count = 0;
  const counting: Backend = {
    ...glslEs300Backend,
    literal: (value, type) => {
      count += 1;
      return glslEs300Backend.literal(value, type);
    },
  };
  emitExpr(sum(terms), counting, parens);
  return count;
};

describe('a long sum', () => {
  it.each(['full', 'minimal'] as const)(
    'spells each term a fixed number of times (%s)',
    (parens) => {
      expect(literalsSpelled(TERMS, parens)).toBeLessThanOrEqual(6 * TERMS);
    },
  );

  it('compiles and checks with 100 terms', () => {
    bothTake(`"use typeshade";\nexport function f(a: f32): f32 { return a${' + a'.repeat(100)}; }`);
  });
});
