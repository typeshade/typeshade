import { describe, expect, it } from 'bun:test';
import { f32T, i32T, u32T, atomicU32T } from '../ir/types.js';
import {
  admittedTypes,
  builtinResultType,
  firstAdmittedBind,
  resolveBuiltinRow,
  supportedRows,
} from './resolve.js';

const vec3 = { kind: 'vec', n: 3, elem: 'f32' } as const;
const vec2u = { kind: 'vec', n: 2, elem: 'u32' } as const;

describe('resolveBuiltinRow', () => {
  it('returns the row that builtinResultType reads its result from', () => {
    const found = resolveBuiltinRow('dot', [vec3, vec3]);
    expect(found?.row.name).toBe('dot');
    expect(found?.bind).toEqual({ N: '3', T: 'f32' });
    expect(found?.params).toEqual([vec3, vec3]);
    expect(found?.ret).toEqual(f32T);
    expect(builtinResultType('dot', [vec3, vec3])).toEqual(found?.ret);
  });

  it('selects the first row whose parameters bind the arguments', () => {
    const scalar = resolveBuiltinRow('clamp', [f32T, f32T, f32T]);
    const vector = resolveBuiltinRow('clamp', [vec2u, vec2u, vec2u]);
    expect(scalar?.row.params).toHaveLength(3);
    expect(scalar?.bind).toEqual({ T: 'f32' });
    expect(vector?.bind).toEqual({ T: 'u32', N: '2' });
    expect(vector?.ret).toEqual(vec2u);
    expect(supportedRows('clamp').indexOf(vector!.row)).toBeLessThan(
      supportedRows('clamp').indexOf(scalar!.row),
    );
  });

  it('keeps the argument type of an atomic location', () => {
    const found = resolveBuiltinRow('atomicAdd', [atomicU32T, u32T]);
    expect(found?.params).toEqual([atomicU32T, u32T]);
    expect(found?.ret).toEqual(u32T);
  });

  it('returns nothing where no row takes the arguments', () => {
    expect(resolveBuiltinRow('dot', [vec3, i32T])).toBeUndefined();
    expect(resolveBuiltinRow('vec3', [f32T, f32T, f32T])).toBeUndefined();
    expect(builtinResultType('dot', [vec3])).toBeUndefined();
  });
});

describe('admittedTypes', () => {
  it('lists the types and lengths of each type parameter, in the order the table writes them', () => {
    const [row] = supportedRows('normalize');
    expect(admittedTypes(row!)).toEqual({ N: ['2', '3', '4'], T: ['f32'] });
    const [clamp] = supportedRows('clamp');
    expect(admittedTypes(clamp!).T).toEqual(['f32', 'i32', 'u32']);
    expect(firstAdmittedBind(clamp!)).toEqual({ T: 'f32', N: '2' });
  });
});
