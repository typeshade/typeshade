import { describe, expect, it } from 'bun:test';
import type { PackLayout } from '../manifest-types.js';
import { pack, type Layout } from '../host-entry.js';
import { encode } from '../../rhi/cpu/codec.js';
import { putDouble, setDouble } from './host-words.js';
import { splitF64 } from './df64-lib/split.js';

const DOUBLES = [0.1, -Math.PI, 2 ** 40 + 0.125, 1e39, Infinity, -Infinity, NaN];
const LOW_AT = 16;

const wordsOf = (write: (dv: DataView) => void): [number, number] => {
  const dv = new DataView(new ArrayBuffer(32));
  write(dv);
  return [dv.getFloat32(0, true), dv.getFloat32(LOW_AT, true)];
};

describe('the two f32 words that the host writes of a double', () => {
  it.each(DOUBLES)('are the pair of splitF64 on each path, for %d', (x) => {
    const pair = splitF64(x);
    const vector: Layout = { k: 'v', n: 3, t: 'f64', lo: LOW_AT };
    const held: PackLayout = { kind: 'vector', size: 3, type: 'f64', lo: LOW_AT };
    const words = new Float32Array(8);
    expect(wordsOf((dv) => setDouble(dv, 0, LOW_AT, x))).toEqual(pair);
    expect(wordsOf((dv) => pack(dv, 0, vector, [x, 0, 0], 'v'))).toEqual(pair);
    expect(wordsOf((dv) => encode(dv, 0, held, [x, 0, 0], 32))).toEqual(pair);
    putDouble(words, 0, LOW_AT / 4, x);
    expect([words[0], words[LOW_AT / 4]]).toEqual(pair);
  });

  it('are left as they are, and no change is reported, when they already hold the double', () => {
    const words = new Float32Array(2);
    expect(putDouble(words, 0, 1, 0.1)).toBe(true);
    expect(putDouble(words, 0, 1, 0.1)).toBe(false);
    expect(putDouble(words, 0, 1, 0.1 + 2 ** -40)).toBe(true);
    expect([...words]).toEqual(splitF64(0.1 + 2 ** -40));
  });
});
