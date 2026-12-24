import { describe, expect, it } from 'bun:test';
import { f32T } from '../../ir/index.js';
import { glslLit } from './spelling.js';

function firstDigits(x: number, count: number): number {
  const [mantissa, exponent] = Math.abs(x).toExponential().split('e');
  return Math.sign(x) * Number(`${mantissa!.slice(0, count + 1)}e${exponent}`);
}

const DEFECT = 588880.2816;

describe('a float literal of GLSL reads back to its f32', () => {
  it('has a case in which nine digits of the double read as a neighbour', () => {
    expect(Math.fround(firstDigits(DEFECT, 9))).not.toBe(Math.fround(DEFECT));
  });

  it.each([DEFECT, -DEFECT, 0.1, 1 / 3, Math.PI, 2.085665361461421])(
    'writes %d so that nine digits of the text read back',
    (value) => {
      const text = glslLit(value, f32T);
      expect(Math.fround(firstDigits(Number(text), 9))).toBe(Math.fround(value));
    },
  );
});
