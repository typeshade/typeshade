// The host option types of Texture.write(), read() and readFloats(), checked by build (change 0050).
// Verifies: Rule 11.11.
import { expectTypeOf, it } from 'vitest';
import type { Texture } from './resources.js';

const probes = (t: Texture, bytes: Uint8Array, halves: Uint16Array, view: DataView): void => {
  t.write(bytes);
  t.write(halves, { layer: 2 });
  t.write(view, { layer: 0, mipLevel: 1, origin: [64, 64], size: [32, 32] });
  void t.read({ layer: 2, mipLevel: 1 });
  void t.readFloats({ layer: 1 });
  // @ts-expect-error a misspelled key is refused
  t.write(bytes, { layers: 1 });
  // @ts-expect-error the data is bytes, not a number array
  t.write([1, 2, 3, 4]);
  // @ts-expect-error origin is a pair
  t.write(bytes, { origin: [1] });
  // @ts-expect-error size is a pair of numbers
  t.write(bytes, { size: ['1', 1] });
  // @ts-expect-error read takes no region
  void t.read({ origin: [0, 0] });
  // @ts-expect-error a layer is a number
  void t.readFloats({ layer: '1' });
};

it('types write(), and the layer and level of read() and readFloats()', () => {
  expectTypeOf<Texture['write']>().returns.toEqualTypeOf<void>();
  expectTypeOf<Texture['read']>().returns.toEqualTypeOf<Promise<Uint8Array>>();
  expectTypeOf<Texture['readFloats']>().returns.toEqualTypeOf<Promise<Float32Array>>();
  expectTypeOf<Parameters<Texture['write']>[0]>().toEqualTypeOf<ArrayBufferView>();
  expectTypeOf(probes).toBeFunction();
});
