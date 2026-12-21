import { describe, expect, it } from 'bun:test';
import { f32, f32T, type StructDecl } from './ir/index.js';
import { structFieldValues } from './struct-field-values.js';

const decl: StructDecl = {
  name: 'P',
  fields: [
    { name: 'a', type: f32T },
    { name: 'b', type: f32T },
  ],
};

describe('structFieldValues', () => {
  it('returns the values in the order of the fields', () => {
    const a = f32(1);
    const b = f32(2);
    expect(structFieldValues(decl, { b, a })).toEqual([a, b]);
  });

  it('throws with the struct and the missing field', () => {
    expect(() => structFieldValues(decl, { a: f32(1) })).toThrow("'P' has no value for field 'b'");
  });
});
