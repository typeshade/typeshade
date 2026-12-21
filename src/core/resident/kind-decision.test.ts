import { describe, expect, it } from 'bun:test';
import {
  decide,
  geometryKind,
  isOpenHere,
  layoutKind,
  ResidentArrayState,
  tentatively,
} from '../resident.js';

const openState = (...numbers: number[]): ResidentArrayState => {
  const state = new ResidentArrayState(new Float32Array(numbers));
  state.open = numbers;
  return state;
};

describe('layoutKind', () => {
  it('is the number type of a scalar, a vector and an array of them', () => {
    expect(layoutKind({ k: 's', t: 'u32' })).toBe('u32');
    expect(layoutKind({ k: 'v', n: 2, t: 'i32' })).toBe('i32');
    expect(layoutKind({ k: 'a', n: null, st: 8, e: { k: 'v', n: 2, t: 'f32' } })).toBe('f32');
  });

  it('is f32 for a matrix and nothing for a struct', () => {
    expect(layoutKind({ k: 'm', c: 2, r: 2, cs: 8 })).toBe('f32');
    expect(layoutKind({ k: 'o', f: [], sz: 0 })).toBeUndefined();
  });
});

describe('geometryKind', () => {
  it('is u32 for indices whatever the attributes are', () => {
    expect(geometryKind('indices', undefined)).toBe('u32');
    expect(geometryKind('indices', [{ format: 'float32x3' }])).toBe('u32');
  });

  it('is the scalar that every vertex attribute format has', () => {
    expect(geometryKind('vertices', [{ format: 'float32x2' }, { format: 'float32x4' }])).toBe(
      'f32',
    );
    expect(geometryKind('vertices', [{ format: 'uint32x2' }])).toBe('u32');
    expect(geometryKind('vertices', [{ format: 'sint32' }])).toBe('i32');
  });

  it('is undefined where the formats differ and where there are none', () => {
    expect(
      geometryKind('vertices', [{ format: 'float32x2' }, { format: 'uint32' }]),
    ).toBeUndefined();
    expect(geometryKind('vertices', undefined)).toBeUndefined();
  });
});

describe('decide', () => {
  it('fixes an open element: the host copy takes the kind and the state records the use', () => {
    const state = openState(1, 2, 3);
    decide(state, 'i32', 'call()', 'a.ts:1');
    expect(state.host).toBeInstanceOf(Int32Array);
    expect([...(state.host as Int32Array)]).toEqual([1, 2, 3]);
    expect(state.open).toBeUndefined();
    expect(state.fixed).toEqual({ kind: 'i32', site: 'a.ts:1' });
  });

  it('takes the whole numbers at the ends of the integer ranges and refuses those past them', () => {
    expect(() => decide(openState(-(2 ** 31), 2 ** 31 - 1), 'i32', 'call()')).not.toThrow();
    expect(() => decide(openState(0, 2 ** 32 - 1), 'u32', 'call()')).not.toThrow();
    expect(() => decide(openState(-(2 ** 31) - 1), 'i32', 'call()')).toThrow(/i32 range/);
    expect(() => decide(openState(2 ** 32), 'u32', 'call()')).toThrow(/u32 range/);
  });

  it('keeps the numbers of an f64 element in full precision', () => {
    const state = openState(0.1);
    decide(state, 'f64', 'call()');
    expect((state.host as Float64Array)[0]).toBe(0.1);
  });

  it('refuses a number that is no whole number of the integer kind, and fixes nothing', () => {
    const state = openState(1, 2.5);
    expect(() => decide(state, 'u32', 'call()')).toThrow(
      /element 1 is 2.5, which is not a whole number in the u32 range/,
    );
    expect(() => decide(openState(-1), 'u32', 'call()')).toThrow(/u32 range/);
    expect(() => decide(openState(2 ** 31), 'i32', 'call()')).toThrow(/i32 range/);
    expect(state.fixed).toBeUndefined();
    expect(state.open).toEqual([1, 2.5]);
  });

  it('refuses another kind once a use fixed the element, and names the first use', () => {
    const state = openState(1);
    decide(state, 'f32', 'first()', () => 'a.ts:7');
    expect(() => decide(state, 'i32', 'second()')).toThrow(
      /takes a Buffer of i32; this Buffer's element is f32, which its first use fixed at a.ts:7/,
    );
    expect(() => decide(state, 'f32', 'third()')).not.toThrow();
  });

  it('leaves the element open for no state and for a kind no Buffer takes', () => {
    const state = openState(1);
    expect(() => decide(undefined, 'f32', 'call()')).not.toThrow();
    decide(state, undefined, 'call()');
    decide(state, 'bool', 'call()');
    expect(state.open).toEqual([1]);
  });
});

describe('tentatively', () => {
  it('returns what the check returns and keeps the fix', () => {
    const state = openState(1, 2);
    const result = tentatively(() => {
      decide(state, 'u32', 'call()');
      return 'taken';
    });
    expect(result).toBe('taken');
    expect(state.fixed?.kind).toBe('u32');
    expect(isOpenHere(state)).toBe(false);
  });

  it('undoes the fix and rethrows when the check throws', () => {
    const state = openState(1, 2);
    const host = state.host;
    expect(() =>
      tentatively(() => {
        decide(state, 'i32', 'call()');
        expect(isOpenHere(state)).toBe(true);
        throw new Error('refused');
      }),
    ).toThrow('refused');
    expect(state.fixed).toBeUndefined();
    expect(state.open).toEqual([1, 2]);
    expect(state.host).toBe(host);
    expect(state.fresh).toBe('host');
    expect(isOpenHere(state)).toBe(true);
  });

  it('lets the outer check undo the fix of an inner one that was taken', () => {
    const state = openState(4);
    expect(() =>
      tentatively(() => {
        tentatively(() => decide(state, 'f32', 'inner()'));
        expect(state.fixed?.kind).toBe('f32');
        throw new Error('outer refused');
      }),
    ).toThrow('outer refused');
    expect(state.fixed).toBeUndefined();
    expect(state.open).toEqual([4]);
  });
});

describe('isOpenHere', () => {
  it('is true for an element no use has fixed and false for one a use fixed', () => {
    const state = openState(1);
    expect(isOpenHere(state)).toBe(true);
    decide(state, 'f32', 'call()');
    expect(isOpenHere(state)).toBe(false);
  });
});
