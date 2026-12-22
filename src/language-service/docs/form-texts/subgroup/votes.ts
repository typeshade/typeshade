import type { FormTexts } from '../types.js';

export const VOTE_FORM_TEXTS: FormTexts = {
  'fn subgroupAll(bool) -> bool': {
    params: [
      'The condition that this lane votes with. Each active lane of the subgroup gives one.',
    ],
    returns: 'True when `e` is true in every active lane. Every active lane gets the same result.',
  },
  'fn subgroupAny(bool) -> bool': {
    params: [
      'The condition that this lane votes with. Each active lane of the subgroup gives one.',
    ],
    returns:
      'True when `e` is true in at least one active lane. Every active lane gets the same result.',
  },
  'fn subgroupBallot(bool) -> vec4<u32>': {
    params: ['The condition that this lane reports. Each active lane of the subgroup gives one.'],
    returns:
      'A `vec4u` bitmask. Bit `i` of the 128 bits is set when lane `i` is active and `pred` is true there. `x` holds lanes 0 to 31, `y` lanes 32 to 63, `z` lanes 64 to 95 and `w` lanes 96 to 127.',
  },
  'fn subgroupElect() -> bool': {
    params: [],
    returns: 'True in the lowest active lane of the subgroup, and false in every other lane.',
  },
};
