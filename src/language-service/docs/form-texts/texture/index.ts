import type { FormTexts } from '../types.js';
import { COMPARE_FORM_TEXTS } from './compare.js';
import { GATHER_FORM_TEXTS } from './gather.js';
import { LOAD_STORE_FORM_TEXTS } from './load-store.js';
import { QUERY_FORM_TEXTS } from './query.js';
import { SAMPLE_FORM_TEXTS } from './sample.js';

export const TEXTURE_FORM_TEXTS: FormTexts = {
  ...SAMPLE_FORM_TEXTS,
  ...COMPARE_FORM_TEXTS,
  ...GATHER_FORM_TEXTS,
  ...LOAD_STORE_FORM_TEXTS,
  ...QUERY_FORM_TEXTS,
};
