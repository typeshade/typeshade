import { ENGLISH } from '../../text/en/index.js';
import type { ShuffleName } from '../../text/form-types/subgroup-texture.js';
import type { FormTexts } from '../types.js';
import { bothForms } from './forms.js';

const t = ENGLISH.forms.subgroup;

const move = (name: string, extra: string, indices: string[], result: string): FormTexts =>
  bothForms(name, {
    kind: 'fiu32_f16',
    extra,
    params: [t.offeredValue, ...indices],
    returns: () => t.moveResult(result),
  });

const shuffle = (name: ShuffleName, extra: string): FormTexts =>
  move(name, extra, [t.shuffles[name].index], t.shuffles[name].result);

export const LANE_MOVE_FORM_TEXTS: FormTexts = {
  ...move('subgroupBroadcast', ', iu32', [t.broadcast.index], t.broadcast.result),
  ...move('subgroupBroadcastFirst', '', [], t.broadcastFirst.result),
  ...shuffle('subgroupShuffle', ', iu32'),
  ...shuffle('subgroupShuffleDown', ', u32'),
  ...shuffle('subgroupShuffleUp', ', u32'),
  ...shuffle('subgroupShuffleXor', ', u32'),
};
