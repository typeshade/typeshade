import { describe, expect, it } from 'bun:test';
import {
  byteSize,
  flatWidth,
  matrixFlat,
  Misfit,
  pack,
  readInto,
  type Layout,
} from '../host-entry.js';

const SCALARS: Layout = { k: 'a', n: null, st: 4, e: { k: 's', t: 'f32' } };
const VECTORS: Layout = { k: 'a', n: null, st: 8, e: { k: 'v', n: 2, t: 'i32' } };
const MATRICES: Layout = { k: 'a', n: null, st: 16, e: { k: 'm', c: 2, r: 2, cs: 8 } };
const refusal = (run: () => unknown): Misfit => {
  try {
    run();
  } catch (error) {
    if (error instanceof Misfit) return error;
    throw error;
  }
  throw new Error('nothing was refused');
};

const STRUCTS: Layout = {
  k: 'a',
  n: null,
  st: 8,
  e: {
    k: 'o',
    f: [
      ['a', 0, { k: 's', t: 'f32' }],
      ['b', 4, { k: 's', t: 'u32' }],
    ],
    sz: 8,
  },
};

describe('flatWidth', () => {
  it('names the lanes and the number type of a scalar and of a vector', () => {
    expect(flatWidth({ k: 's', t: 'u32' })).toEqual({ n: 1, t: 'u32' });
    expect(flatWidth({ k: 'v', n: 3, t: 'f32' })).toEqual({ n: 3, t: 'f32' });
  });

  it('names nothing for a matrix, an array and a struct', () => {
    expect(flatWidth({ k: 'm', c: 2, r: 2, cs: 8 })).toBeUndefined();
    expect(flatWidth(SCALARS)).toBeUndefined();
    expect(flatWidth(STRUCTS)).toBeUndefined();
  });
});

describe('matrixFlat', () => {
  const matrix: Layout = { k: 'm', c: 3, r: 2, cs: 8 };

  it('counts the components of a matrix held in a Float32Array', () => {
    expect(matrixFlat(matrix, new Float32Array(6))).toEqual({ n: 6, t: 'f32' });
  });

  it('refuses a value that is no Float32Array and an element that is no matrix', () => {
    expect(matrixFlat(matrix, [1, 2, 3, 4, 5, 6])).toBeUndefined();
    expect(matrixFlat(matrix, new Int32Array(6))).toBeUndefined();
    expect(matrixFlat({ k: 's', t: 'f32' }, new Float32Array(6))).toBeUndefined();
  });
});

describe('the count of a runtime-sized array, through byteSize', () => {
  it('counts the elements of a typed array by the width of one element', () => {
    expect(byteSize(SCALARS, new Float32Array(5), 'p')).toBe(20);
    expect(byteSize(VECTORS, new Int32Array(6), 'p')).toBe(24);
    expect(byteSize(MATRICES, new Float32Array(8), 'p')).toBe(32);
  });

  it('counts the elements of an array of structs by its length', () => {
    expect(byteSize(STRUCTS, [{}, {}, {}], 'p')).toBe(24);
  });

  it('refuses a value of another typed array, naming the path and the expected class', () => {
    const misfit = refusal(() => byteSize(SCALARS, new Int32Array(2), 'xs'));
    expect(misfit.path).toBe('xs');
    expect(misfit.problem).toBe('got a Int32Array, not a Float32Array');
  });

  it('refuses a typed array that is not a whole number of elements', () => {
    expect(refusal(() => byteSize(VECTORS, new Int32Array(5), 'xs')).problem).toBe(
      'got 5 numbers, which is not a whole number of 2-component elements',
    );
  });

  it('refuses a plain value for an array of structs, and an empty array', () => {
    expect(refusal(() => byteSize(STRUCTS, 7, 'xs')).problem).toBe('got number 7, not an array');
    expect(refusal(() => byteSize(SCALARS, new Float32Array(0), 'xs')).problem).toBe(
      'got an empty array, which WebGPU cannot bind',
    );
  });
});

describe('readInto writes a vector into the list the caller holds', () => {
  const vector: Layout = { k: 'v', n: 2, t: 'f32' };
  const bytes = (): DataView => {
    const dv = new DataView(new ArrayBuffer(8));
    pack(dv, 0, vector, [1.5, -2], 'v');
    return dv;
  };

  it('fills an array or a typed array of the same length in place', () => {
    const list = [0, 0];
    const typed = new Float32Array(2);
    expect(readInto(bytes(), 0, vector, list)).toBe(list);
    expect(readInto(bytes(), 0, vector, typed)).toBe(typed);
    expect(list).toEqual([1.5, -2]);
    expect([...typed]).toEqual([1.5, -2]);
  });

  it('gives a new array for a frozen list, a list of another length and a non-object', () => {
    const frozen = Object.freeze([0, 0]);
    for (const target of [frozen, [0, 0, 0], undefined, 3]) {
      const out = readInto(bytes(), 0, vector, target) as number[];
      expect(out).not.toBe(target);
      expect(out).toEqual([1.5, -2]);
    }
    expect(frozen).toEqual([0, 0]);
  });
});

describe('pack of a scalar the entry writes', () => {
  const scalar: Layout = { k: 's', t: 'i32' };

  it('takes the number from a typed array of length 1 and writes it', () => {
    const dv = new DataView(new ArrayBuffer(4));
    pack(dv, 0, scalar, new Int32Array([-7]), 'n', true);
    expect(dv.getInt32(0, true)).toBe(-7);
  });

  it('refuses a plain number, a typed array of another class and one of another length', () => {
    const dv = new DataView(new ArrayBuffer(4));
    for (const value of [3, new Float32Array([3]), new Int32Array(2)])
      expect(refusal(() => pack(dv, 0, scalar, value, 'n', true)).problem).toMatch(
        /a scalar the entry writes is passed as a Int32Array of length 1/,
      );
  });

  it('takes a plain number when the binding is only read', () => {
    const dv = new DataView(new ArrayBuffer(4));
    pack(dv, 0, scalar, 12, 'n');
    expect(dv.getInt32(0, true)).toBe(12);
    expect(refusal(() => pack(dv, 0, scalar, 1.5, 'n')).problem).toBe(
      'got 1.5, which is not a whole number in the i32 range',
    );
  });
});
