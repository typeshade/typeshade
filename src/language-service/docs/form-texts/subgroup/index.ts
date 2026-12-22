import type { FormTexts } from '../types.js';
import { LANE_MOVE_FORM_TEXTS } from './lane-moves.js';
import { REDUCTION_FORM_TEXTS } from './reductions.js';
import { VOTE_FORM_TEXTS } from './votes.js';

export const SUBGROUP_FORM_TEXTS: FormTexts = {
  ...REDUCTION_FORM_TEXTS,
  ...VOTE_FORM_TEXTS,
  ...LANE_MOVE_FORM_TEXTS,
};
