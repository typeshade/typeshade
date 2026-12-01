import { describe, expect, it } from 'vitest';
import { generatedOverloads } from './builtin-signatures.js';

describe('generated overload parameter names', () => {
  const overloads = generatedOverloads();
  const all = [...overloads.values()].flat();

  it('never leaves a placeholder name p0, p1, … in a signature', () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.filter((signature) => /[(,] ?p\d+:/.test(signature))).toEqual([]);
  });

  it('names the parameters of a row that gives none a0, a1, … in order', () => {
    expect(overloads.get('clamp')?.[0]).toContain('(a0: V, a1: V, a2: V)');
    expect(overloads.get('abs')?.[1]).toContain('(a0: P0)');
  });

  it('names the location and value parameters of an atomic and the array of arrayLength', () => {
    expect(overloads.get('atomicAdd')).toEqual([
      'declare function atomicAdd<T extends u32 | i32>(location: atomic<T>, value: T): T',
    ]);
    expect(overloads.get('atomicCompareExchangeWeak')?.[0]).toContain(
      '(location: atomic<T>, compare: T, value: T)',
    );
    expect(overloads.get('arrayLength')?.[0]).toContain('(xs: array<T>)');
  });
});
