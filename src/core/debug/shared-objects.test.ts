import { describe, expect, it } from 'bun:test';
import { hasParts, holdsOneObjectTwice } from './shared-objects.js';

describe('an object that stands in two places', () => {
  const v = [1, 2];

  it.each([
    ['an element', [Array(2).fill({ v })]],
    ['a part of two elements', [[{ v }, { v }]]],
    ['a part after an empty slot', [[{ r: [null, v] }, { r: [[3, 4], v] }]]],
    ['two bindings', [[{ v }], v]],
  ])('is found as %s', (_label, roots) => {
    expect(holdsOneObjectTwice(roots)).toBe(true);
  });

  it('is not found among separate objects with equal values', () => {
    expect(
      holdsOneObjectTwice([[{ v: [1, 2] }, { v: [1, 2] }], [1, 1], new Float32Array(2), 3]),
    ).toBe(false);
  });

  it('is found, and the search ends, on an object that holds itself', () => {
    const loop: { self?: object } = {};
    loop.self = loop;
    expect(holdsOneObjectTwice([loop])).toBe(true);
  });

  it('sees parts in a struct and an array of them, and none in numbers', () => {
    expect([{ v }, [v], [null, v]].every(hasParts)).toBe(true);
    expect([v, { b: 1 }, new Float32Array(2), 3, undefined].some(hasParts)).toBe(false);
  });
});
