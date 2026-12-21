import { describe, expect, it } from 'bun:test';
import { docOf } from './doc-of.js';

describe('docOf', () => {
  it('returns the entry of a name that the record holds', () => {
    expect(docOf({ abs: 'absolute value' }, 'abs')).toBe('absolute value');
  });

  it('throws with the missing name', () => {
    expect(() => docOf({ abs: 'absolute value' }, 'nope')).toThrow(
      "no documentation entry for 'nope'",
    );
  });
});
