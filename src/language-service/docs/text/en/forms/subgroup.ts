import type { ElementKind, SubgroupTexts } from '../../form-types/subgroup-texture.js';

const COMPONENTS: Readonly<Record<ElementKind, string>> = {
  fiu32_f16: '`f32`, `i32` or `u32`',
  iu32: '`i32` or `u32`',
};

const SAME_TYPE = 'Its type is the type of `value`.';

const perComponent = (text: string, vector: boolean): string =>
  vector ? `${text} Each component is reduced on its own.` : text;

export const SUBGROUP_TEXTS: SubgroupTexts = {
  vectorType: (kind) => `The vector type of \`value\`. Its components are ${COMPONENTS[kind]}.`,
  scalarType: (kind) => `The scalar type of \`value\`: ${COMPONENTS[kind]}.`,
  contribution: (value) => `${value} Each active lane of the subgroup gives one.`,
  reductionResult: (result, vector) =>
    perComponent(`${result} Every active lane gets the same result. ${SAME_TYPE}`, vector),
  scanResult: (result, first, vector) => perComponent(`${result} ${first} ${SAME_TYPE}`, vector),
  moveResult: (result) => `${result} ${SAME_TYPE}`,
  offeredValue: 'The value that this lane offers to the other lanes.',
  reductions: {
    subgroupAdd: {
      value: 'The value that this lane adds to the sum.',
      result: 'The sum of `value` over the active lanes of the subgroup.',
    },
    subgroupMul: {
      value: 'The value that this lane multiplies into the product.',
      result: 'The product of `value` over the active lanes of the subgroup.',
    },
    subgroupMin: {
      value: 'The value that this lane gives to the minimum.',
      result: 'The least `value` over the active lanes of the subgroup.',
    },
    subgroupMax: {
      value: 'The value that this lane gives to the maximum.',
      result: 'The greatest `value` over the active lanes of the subgroup.',
    },
    subgroupAnd: {
      value: 'The bits that this lane combines with the bitwise AND.',
      result: 'The bitwise AND of `value` over the active lanes of the subgroup.',
    },
    subgroupOr: {
      value: 'The bits that this lane combines with the bitwise OR.',
      result: 'The bitwise OR of `value` over the active lanes of the subgroup.',
    },
    subgroupXor: {
      value: 'The bits that this lane combines with the bitwise XOR.',
      result: 'The bitwise XOR of `value` over the active lanes of the subgroup.',
    },
  },
  scans: {
    subgroupExclusiveAdd: {
      value: 'The value that this lane adds to the running sum.',
      result: 'The sum of `value` over the active lanes before this lane.',
      first: 'The first active lane gets 0.',
    },
    subgroupInclusiveAdd: {
      value: 'The value that this lane adds to the running sum.',
      result: 'The sum of `value` over the active lanes up to and including this lane.',
      first: 'The first active lane gets its own `value`.',
    },
    subgroupExclusiveMul: {
      value: 'The value that this lane multiplies into the running product.',
      result: 'The product of `value` over the active lanes before this lane.',
      first: 'The first active lane gets 1.',
    },
    subgroupInclusiveMul: {
      value: 'The value that this lane multiplies into the running product.',
      result: 'The product of `value` over the active lanes up to and including this lane.',
      first: 'The first active lane gets its own `value`.',
    },
  },
  broadcast: {
    index:
      'The index of the lane to read from, as an `i32` or `u32`. It must be an integer literal written in the call, from 0 to 127. Lane `sourceLaneIndex` must be active.',
    result: 'The `value` of lane `sourceLaneIndex`, the same in every active lane.',
  },
  broadcastFirst: {
    result: 'The `value` of the lowest active lane, the same in every active lane.',
  },
  shuffles: {
    subgroupShuffle: {
      index:
        'The index of the lane to read from, as an `i32` or `u32`. It can differ between lanes.',
      result:
        'The `value` of lane `sourceLaneIndex`. If that lane is not active, the result is indeterminate.',
    },
    subgroupShuffleDown: {
      index:
        'The distance, as a `u32`, from this lane up to the lane to read from. It must be the same in every lane of the subgroup.',
      result:
        'The `value` of the lane whose index is the index of this lane plus `delta`. If that lane is not active, the result is indeterminate.',
    },
    subgroupShuffleUp: {
      index:
        'The distance, as a `u32`, from this lane down to the lane to read from. It must be the same in every lane of the subgroup.',
      result:
        'The `value` of the lane whose index is the index of this lane minus `delta`. If that lane is not active, the result is indeterminate.',
    },
    subgroupShuffleXor: {
      index:
        'The `u32` bits that flip the index of this lane to give the index of the lane to read from. It must be the same in every lane of the subgroup.',
      result:
        'The `value` of the lane whose index is the index of this lane XOR `mask`. If that lane is not active, the result is indeterminate.',
    },
  },
  all: {
    params: [
      'The condition that this lane votes with. Each active lane of the subgroup gives one.',
    ],
    returns: 'True when `e` is true in every active lane. Every active lane gets the same result.',
  },
  any: {
    params: [
      'The condition that this lane votes with. Each active lane of the subgroup gives one.',
    ],
    returns:
      'True when `e` is true in at least one active lane. Every active lane gets the same result.',
  },
  ballot: {
    params: ['The condition that this lane reports. Each active lane of the subgroup gives one.'],
    returns:
      'A `vec4u` bitmask. Bit `i` of the 128 bits is set when lane `i` is active and `pred` is true there. `x` holds lanes 0 to 31, `y` lanes 32 to 63, `z` lanes 64 to 95 and `w` lanes 96 to 127.',
  },
  elect: {
    params: [],
    returns: 'True in the lowest active lane of the subgroup, and false in every other lane.',
  },
};
