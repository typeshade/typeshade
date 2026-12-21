import { describe, expect, it } from 'bun:test';
import type { StructDecl } from '../ir/index.js';
import { arrayT, f32T, structT, vec2fT, vec3fT } from '../ir/types.js';
import { zeroOf } from '../cpu-runtime/values.js';
import { zeroLit } from './zero-literal.js';

const evaluate = (text: string): unknown => new Function(`return ${text};`)();

const POINT: StructDecl = {
  name: 'P',
  fields: [
    { name: 'at', type: vec3fT },
    { name: 'hist', type: arrayT(f32T, 40) },
  ],
} as StructDecl;
const STRUCTS = new Map([['P', POINT]]);

describe('the zero value of an array in generated code', () => {
  it('has a text whose length does not grow with the array', () => {
    const small = zeroLit(arrayT(f32T, 1 << 10), STRUCTS).length;
    const large = zeroLit(arrayT(f32T, 1 << 20), STRUCTS).length;
    expect(large).toBeLessThanOrEqual(small + 8);
  });

  it('evaluates to the zero value the interpreter builds', () => {
    for (const t of [arrayT(f32T, 3), arrayT(f32T, 100), arrayT(structT('P'), 20)])
      expect(evaluate(zeroLit(t, STRUCTS))).toEqual(zeroOf(t, STRUCTS));
  });

  it('gives each element an object of its own', () => {
    const zero = evaluate(zeroLit(arrayT(vec2fT, 50), STRUCTS)) as number[][];
    zero[0]![0] = 7;
    expect(zero[1]![0]).toBe(0);
  });
});
