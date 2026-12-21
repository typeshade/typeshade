import { describe, expect, it } from 'bun:test';
import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import { matchOverload } from './match-overload.js';
import { supportedRemarksForms } from './supported-forms.js';

const verdictOf = (signature: string) => {
  const { row } = supportedRemarksForms().find((f) => f.row.signature === signature)!;
  return matchOverload(row, WGSL_SPEC_DESCRIPTIONS.functions[row.name]);
};

describe('matchOverload', () => {
  it('binds a metavariable to one shape across the parameters of mix', () => {
    expect(verdictOf('fn mix<T: f32_f16>(T, T, T) -> T')).toEqual({ kind: 'match', overload: 0 });
    expect(
      verdictOf('fn mix<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, vec<N, T>) -> vec<N, T>'),
    ).toEqual({
      kind: 'match',
      overload: 0,
    });
    expect(verdictOf('fn mix<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, T) -> vec<N, T>')).toEqual({
      kind: 'match',
      overload: 1,
    });
  });

  it('tells the scalar and the vector overload of all apart', () => {
    expect(verdictOf('fn all(bool) -> bool')).toEqual({ kind: 'match', overload: 1 });
    expect(verdictOf('fn all<N: num>(vec<N, bool>) -> bool')).toEqual({
      kind: 'match',
      overload: 0,
    });
  });

  it('matches a pointer to an atomic and a pointer to a runtime array', () => {
    expect(
      verdictOf(
        'fn atomicAdd<T: iu32, S: workgroup_or_storage>(ptr<S, atomic<T>, read_write>, T) -> T',
      ),
    ).toEqual({ kind: 'match', overload: 0 });
    expect(
      verdictOf(
        'fn arrayLength<T, AS: workgroup_uniform_storage, A: access>(ptr<AS, runtime_array<T>, A>) -> u32',
      ),
    ).toEqual({ kind: 'match', overload: 0 });
  });

  it('finds two overloads where a constraint spans both element types', () => {
    expect(verdictOf('fn extractBits<T: iu32>(T, u32, u32) -> T')).toEqual({
      kind: 'none',
      reason: 'more than one overload',
    });
  });

  it('finds no overload where the specification has none of that name', () => {
    const { row } = supportedRemarksForms()[0]!;
    expect(matchOverload(row, undefined)).toEqual({ kind: 'none', reason: 'no overload' });
  });
});
