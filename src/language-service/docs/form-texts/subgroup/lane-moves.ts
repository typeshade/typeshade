import type { FormTexts } from '../types.js';
import { bothForms } from './forms.js';

const VALUE = 'The value that this lane offers to the other lanes.';
const SAME_TYPE = 'Its type is the type of `value`.';

const shuffle = (name: string, extra: string, index: string, result: string): FormTexts =>
  bothForms(name, {
    kind: 'fiu32_f16',
    extra,
    params: [VALUE, index],
    returns: `${result} ${SAME_TYPE}`,
  });

export const LANE_MOVE_FORM_TEXTS: FormTexts = {
  ...bothForms('subgroupBroadcast', {
    kind: 'fiu32_f16',
    extra: ', iu32',
    params: [
      VALUE,
      'The index of the lane to read from, as an `i32` or `u32`. It must be a constant written in the call, from 0 to 127.',
    ],
    returns: `The \`value\` of lane \`sourceLaneIndex\`, the same in every active lane. ${SAME_TYPE}`,
  }),
  ...bothForms('subgroupBroadcastFirst', {
    kind: 'fiu32_f16',
    params: [VALUE],
    returns: `The \`value\` of the lowest active lane, the same in every active lane. ${SAME_TYPE}`,
  }),
  ...shuffle(
    'subgroupShuffle',
    ', iu32',
    'The index of the lane to read from, as an `i32` or `u32`. It can differ between lanes.',
    'The `value` of lane `sourceLaneIndex`.',
  ),
  ...shuffle(
    'subgroupShuffleDown',
    ', u32',
    'The distance, as a `u32`, from this lane up to the lane to read from.',
    'The `value` of the lane `delta` above this lane.',
  ),
  ...shuffle(
    'subgroupShuffleUp',
    ', u32',
    'The distance, as a `u32`, from this lane down to the lane to read from.',
    'The `value` of the lane `delta` below this lane.',
  ),
  ...shuffle(
    'subgroupShuffleXor',
    ', u32',
    'The bits that flip the index of this lane to give the index of the lane to read from.',
    'The `value` of the lane whose index is the index of this lane XOR `mask`.',
  ),
};
