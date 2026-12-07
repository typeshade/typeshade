import { describe, it } from 'vitest';
import { bothTake } from '../testing/both-halves.js';
import { MODULE, OPERAND, PLACES, WRAPPINGS } from './diagnostics-wrapped-fixtures.js';

describe('an operation on a vector is taken in each place of a value, however it is wrapped (Rule 12.7)', () => {
  for (const [placeName, place] of Object.entries(PLACES)) {
    describe(placeName, () => {
      for (const [wrappingName, wrap] of Object.entries(WRAPPINGS)) {
        it(`takes it ${wrappingName}`, () => {
          bothTake(place.source(wrap(place.operand ?? OPERAND, 'vec3'), 'vec3'));
        });
      }
    });
  }

  it('takes an index of a parenthesized operation on a vector', () => {
    bothTake(MODULE('', '  const c = (v * 2.)[0];'));
  });

  it('takes a phony assignment in the initializer and the incrementor of a for', () => {
    const declarations = 'function h(y: f32): f32 {\n  return y;\n}';
    bothTake(MODULE(declarations, '  for (_ = h(1.); v.x < 0.; ) {\n  }'));
    bothTake(MODULE(declarations, '  for (let i = 0; i < 2; _ = h(1.)) {\n    i++;\n  }'));
  });

  it('takes an object literal that leaves out the methods of a class, as an argument', () => {
    const declarations =
      'class C {\n  a: f32 = 1.;\n  b: f32 = 2.;\n  m(): f32 {\n    return this.a;\n  }\n}\nfunction g(c: C): f32 {\n  return c.a;\n}';
    bothTake(MODULE(declarations, '  const r = g({ a: 1., b: 2. });'));
    bothTake(MODULE(declarations, '  const r = g(({ a: 1., b: 2. }));'));
  });
});
