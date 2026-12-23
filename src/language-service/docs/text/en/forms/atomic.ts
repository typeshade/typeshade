import type { AtomicTexts } from '../../form-types/atomic-extension.js';

export const ATOMIC_TEXTS: AtomicTexts = {
  location:
    'The atomic to update, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding.',
  pair: 'The `atomic<vec2u>` to update, such as `vis[i]`. It lives in a `read_write` storage binding.',
  elementType: 'The element type of `location`: `u32` or `i32`.',
  previous: 'The value that `location` held before the call.',
  add: 'The value to add to `location`. Its type is the element type of `location`.',
  subtract: 'The value to subtract from `location`. Its type is the element type of `location`.',
  minimum:
    'The value to compare with `location`. The smaller of the two is stored. Its type is the element type of `location`.',
  maximum:
    'The value to compare with `location`. The larger of the two is stored. Its type is the element type of `location`.',
  and: 'The mask for the bitwise AND with `location`. Its type is the element type of `location`.',
  or: 'The mask for the bitwise OR with `location`. Its type is the element type of `location`.',
  xor: 'The mask for the bitwise XOR with `location`. Its type is the element type of `location`.',
  exchange: 'The value to store in `location`. Its type is the element type of `location`.',
  loadLocation:
    'The atomic to read, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding.',
  loaded: 'The value of `location`, of its element type.',
  store: 'The value to write to `location`. Its type is the element type of `location`.',
  expected:
    'The value that `location` must hold for the store to happen. Its type is the element type of `location`.',
  replacement:
    'The value to store in `location` when it holds `compare`. Its type is the element type of `location`.',
  exchangeResult:
    'A struct. Its field `old_value` is the value that `location` held before the call. Its field `exchanged` is true when `value` was stored. The store can fail even when `location` holds `compare`; read `exchanged`.',
  largerPair:
    'The pair to compare with `location`, read as the unsigned 64-bit value `(y << 32) | x`. The larger of the two is stored.',
  smallerPair:
    'The pair to compare with `location`, read as the unsigned 64-bit value `(y << 32) | x`. The smaller of the two is stored.',
};
