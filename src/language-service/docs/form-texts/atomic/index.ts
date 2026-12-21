import type { FormTexts } from '../types.js';

const BINS =
  'The atomic to update, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding.';
const PAIR =
  'The `atomic<vec2u>` to update, such as `vis[i]`. It lives in a `read_write` storage binding.';
const ELEMENT = {
  T: 'The element type of `location`: `u32` or `i32`.',
};
const OLD = 'The value that `location` held before the call.';

const key = (name: string, params: string, result: string): string =>
  `fn ${name}<T: iu32, S: workgroup_or_storage>(ptr<S, atomic<T>, read_write>${params})${result}`;

export const ATOMIC_FORM_TEXTS: FormTexts = {
  [key('atomicAdd', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [BINS, 'The value to add to `location`. Its type is the element type of `location`.'],
    returns: OLD,
  },
  [key('atomicSub', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The value to subtract from `location`. Its type is the element type of `location`.',
    ],
    returns: OLD,
  },
  [key('atomicMin', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The value to compare with `location`. The smaller of the two is stored. Its type is the element type of `location`.',
    ],
    returns: OLD,
  },
  [key('atomicMax', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The value to compare with `location`. The larger of the two is stored. Its type is the element type of `location`.',
    ],
    returns: OLD,
  },
  [key('atomicAnd', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The mask for the bitwise AND with `location`. Its type is the element type of `location`.',
    ],
    returns: OLD,
  },
  [key('atomicOr', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The mask for the bitwise OR with `location`. Its type is the element type of `location`.',
    ],
    returns: OLD,
  },
  [key('atomicXor', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The mask for the bitwise XOR with `location`. Its type is the element type of `location`.',
    ],
    returns: OLD,
  },
  [key('atomicExchange', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [BINS, 'The value to store in `location`. Its type is the element type of `location`.'],
    returns: OLD,
  },
  [key('atomicLoad', '', ' -> T')]: {
    typeParams: ELEMENT,
    params: [
      'The atomic to read, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding.',
    ],
    returns: 'The value of `location`, of its element type.',
  },
  [key('atomicStore', ', T', '')]: {
    typeParams: ELEMENT,
    params: [BINS, 'The value to write to `location`. Its type is the element type of `location`.'],
  },
  [key('atomicCompareExchangeWeak', ', T, T', ' -> __atomic_compare_exchange_result<T>')]: {
    typeParams: ELEMENT,
    params: [
      BINS,
      'The value that `location` must hold for the store to happen. Its type is the element type of `location`.',
      'The value to store in `location` when it holds `compare`. Its type is the element type of `location`.',
    ],
    returns:
      'A struct. Its field `old_value` is the value that `location` held before the call. Its field `exchanged` is true when `value` was stored. The store can fail even when `location` holds `compare`; read `exchanged`.',
  },
  'fn atomicStoreMax(ptr<storage, atomic<vec2<u32>>, read_write>, vec2<u32>)': {
    params: [
      PAIR,
      'The pair to compare with `location`, read as the unsigned 64-bit value `(y << 32) | x`. The larger of the two is stored.',
    ],
  },
  'fn atomicStoreMin(ptr<storage, atomic<vec2<u32>>, read_write>, vec2<u32>)': {
    params: [
      PAIR,
      'The pair to compare with `location`, read as the unsigned 64-bit value `(y << 32) | x`. The smaller of the two is stored.',
    ],
  },
};
