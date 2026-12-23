import { describe, expect, it } from 'bun:test';
import { hasParts, sharedObjects } from './shared-objects.js';

describe('the objects that stand in two places', () => {
  it('holds a shared object with all that is inside it, and nothing else', () => {
    const v = [1, 2];
    const q = { v, b: 3 };
    const own = { v: [1, 2], b: 3 };
    const shared = sharedObjects([[{ q }, { q }, { q: own }], { w: [4, 5] }]);
    expect(shared).toEqual(new Set<object>([q, v]));
    expect(shared.has(own)).toBe(false);
  });

  it('ends on an object that holds itself', () => {
    const loop: { self?: object } = {};
    loop.self = loop;
    expect(sharedObjects([loop]).has(loop)).toBe(true);
  });

  it('sees parts in a struct and an array of them, and none in numbers', () => {
    expect(hasParts({ v: [1, 2] })).toBe(true);
    expect(hasParts([[1, 2]])).toBe(true);
    expect([[1, 2], { b: 1 }, new Float32Array(2), 3, undefined].some(hasParts)).toBe(false);
  });
});
