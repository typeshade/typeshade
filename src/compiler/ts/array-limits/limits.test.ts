import { describe, expect, it } from 'bun:test';
import { arrayT, f32T, vec4fT } from '../../../core/ir/types.js';
import { Sizer } from './sizer.js';
import { arrayBytes, firstOverBytes, firstOverCount, structBytesSentence } from './limits.js';

describe('the byte size of a list', () => {
  it('is exact above 2^32 and is computed with no loop over the elements', () => {
    expect(arrayBytes(arrayT(vec4fT, 2147483647))).toBe(34359738352n);
    expect(arrayBytes(arrayT(arrayT(f32T, 2147483647), 2147483647))).toBe(
      2147483647n * 8589934588n,
    );
  });

  it('is unknown for a list whose length an override gives', () => {
    expect(arrayBytes({ kind: 'array', elem: f32T, size: 2147483647, sizeOverride: 'N' })).toBe(
      undefined,
    );
  });

  it('is unknown for an element that has no byte layout', () => {
    expect(arrayBytes(arrayT({ kind: 'sampler' }, 4))).toBe(undefined);
  });

  it('is reported for the inner list before the outer one', () => {
    const found = firstOverBytes(arrayT(arrayT(f32T, 1073741824), 2));
    expect(found?.array.size).toBe(1073741824);
  });
});

describe('the element count of a list outside storage', () => {
  it('stops at a struct that holds itself through a list', () => {
    const structs = new Map([
      ['S', { name: 'S', fields: [{ name: 's', type: arrayT({ kind: 'struct', name: 'S' }, 2) }] }],
    ]);
    expect(firstOverCount({ kind: 'struct', name: 'S' }, structs)).toBe(undefined);
  });

  it('ignores a list whose length an override gives', () => {
    expect(
      firstOverCount({ kind: 'array', elem: f32T, size: 70000, sizeOverride: 'N' }, new Map()),
    ).toBe(undefined);
  });
});

describe('the byte size of a struct', () => {
  it('is unknown for a struct that the module does not declare', () => {
    expect(structBytesSentence('Missing', new Sizer())).toBe(undefined);
  });
});
