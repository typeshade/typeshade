import { describe, expect, it } from 'bun:test';
import { parseSpecSignature, signatureLine } from './spec-signature.js';

describe('parseSpecSignature', () => {
  it('reads names, types and the result, with nested commas and a space before the colon', () => {
    const signature = parseSpecSignature(
      'fn atomicAdd(atomic_ptr: ptr<AS, atomic<T>, read_write>, v : T) -> T',
    );
    expect(signature.name).toBe('atomicAdd');
    expect(signature.parameters).toEqual([
      { name: 'atomic_ptr', type: 'ptr<AS, atomic<T>, read_write>' },
      { name: 'v', type: 'T' },
    ]);
    expect(signature.result).toBe('T');
  });

  it('reads a signature with no parameter and no result', () => {
    expect(signatureLine(parseSpecSignature('fn workgroupBarrier()'), [])).toBe(
      'fn workgroupBarrier()',
    );
  });

  it('writes the declared names and keeps the metavariables', () => {
    expect(
      signatureLine(parseSpecSignature('fn mix(e1: T2, e2: T2, e3: T) -> T2'), ['a', 'b', 't']),
    ).toBe('fn mix(a: T2, b: T2, t: T) -> T2');
  });
});
