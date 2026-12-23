import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.subgroup;

export const VOTE_FORM_TEXTS: FormTexts = {
  'fn subgroupAll(bool) -> bool': t.all,
  'fn subgroupAny(bool) -> bool': t.any,
  'fn subgroupBallot(bool) -> vec4<u32>': t.ballot,
  'fn subgroupElect() -> bool': t.elect,
};
