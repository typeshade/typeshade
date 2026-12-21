import { describe, expect, it } from 'bun:test';
import { fieldIndex } from './values.js';

describe('fieldIndex', () => {
  it('maps xyzw and rgba to the component index', () => {
    expect(['x', 'y', 'z', 'w'].map(fieldIndex)).toEqual([0, 1, 2, 3]);
    expect(['r', 'g', 'b', 'a'].map(fieldIndex)).toEqual([0, 1, 2, 3]);
  });

  it('throws for a name that is no component', () => {
    expect(() => fieldIndex('q')).toThrow("no component named 'q'");
  });
});
