import { describe, expect, it } from 'bun:test';
import type { ShaderType } from '../../core/ir/types.js';
import { bothTake } from '../../testing/both-halves.js';
import { spellShaderType } from './spell-type.js';

const VECTOR_NAMES = [
  ['f32', ''],
  ['i32', 'i'],
  ['u32', 'u'],
  ['bool', 'b'],
] as const;

describe('spellShaderType', () => {
  it.each(
    VECTOR_NAMES.flatMap(([elem, suffix]) => [2, 3, 4].map((n) => [elem, n, suffix] as const)),
  )('spells a vector of %s with %i lanes with the ambient name', (elem, n, suffix) => {
    const t = { kind: 'vec', n, elem } as ShaderType;
    expect(spellShaderType(t)).toBe(`vec${n}${suffix}`);
  });

  it.each([2, 3, 4])('spells an f64 vector of %i lanes', (n) => {
    expect(spellShaderType({ kind: 'vec64', n } as ShaderType)).toBe(`vec${n}f64`);
  });

  it.each([2, 3, 4].flatMap((c) => [2, 3, 4].map((r) => [c, r] as const)))(
    'spells an f32 matrix %ix%i without a type argument',
    (cols, rows) => {
      expect(spellShaderType({ kind: 'mat', cols, rows, elem: 'f32' } as ShaderType)).toBe(
        `mat${cols}x${rows}`,
      );
    },
  );

  it.each([2, 3, 4])('keeps the type argument of an f64 matrix of order %i', (n) => {
    expect(
      spellShaderType({
        kind: 'mat',
        cols: n,
        rows: n,
        elem: 'f64',
      } as ShaderType),
    ).toBe(`mat${n}x${n}<f64>`);
  });

  it('spells the element of an array in the short form', () => {
    const t = {
      kind: 'array',
      elem: { kind: 'vec', n: 3, elem: 'f32' },
      size: 3,
    } as ShaderType;
    expect(spellShaderType(t)).toBe('array<vec3, 3>');
  });

  it('reads the same in the hover of a function of the author', () => {
    const source = `"use typeshade";
function shade(c: vec3<f32>): vec3 {
  return c * 0.5;
}
`;
    expect(bothTake(source).hover('shade(c')).toContain('function shade(c: vec3): vec3');
  });
});
