import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.atomic;
const ELEMENT = { T: t.elementType };

const key = (name: string, params: string, result: string): string =>
  `fn ${name}<T: iu32, S: workgroup_or_storage>(ptr<S, atomic<T>, read_write>${params})${result}`;

export const ATOMIC_FORM_TEXTS: FormTexts = {
  [key('atomicAdd', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.add],
    returns: t.previous,
  },
  [key('atomicSub', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.subtract],
    returns: t.previous,
  },
  [key('atomicMin', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.minimum],
    returns: t.previous,
  },
  [key('atomicMax', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.maximum],
    returns: t.previous,
  },
  [key('atomicAnd', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.and],
    returns: t.previous,
  },
  [key('atomicOr', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.or],
    returns: t.previous,
  },
  [key('atomicXor', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.xor],
    returns: t.previous,
  },
  [key('atomicExchange', ', T', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.location, t.exchange],
    returns: t.previous,
  },
  [key('atomicLoad', '', ' -> T')]: {
    typeParams: ELEMENT,
    params: [t.loadLocation],
    returns: t.loaded,
  },
  [key('atomicStore', ', T', '')]: {
    typeParams: ELEMENT,
    params: [t.location, t.store],
  },
  [key('atomicCompareExchangeWeak', ', T, T', ' -> __atomic_compare_exchange_result<T>')]: {
    typeParams: ELEMENT,
    params: [t.location, t.expected, t.replacement],
    returns: t.exchangeResult,
  },
  'fn atomicStoreMax(ptr<storage, atomic<vec2<u32>>, read_write>, vec2<u32>)': {
    params: [t.pair, t.largerPair],
  },
  'fn atomicStoreMin(ptr<storage, atomic<vec2<u32>>, read_write>, vec2<u32>)': {
    params: [t.pair, t.smallerPair],
  },
};
