import { ENGLISH } from '../../text/en/index.js';
import type {
  ElementKind,
  ReductionName,
  ScanName,
} from '../../text/form-types/subgroup-texture.js';
import type { FormTexts } from '../types.js';
import { bothForms } from './forms.js';

const t = ENGLISH.forms.subgroup;

const reduction = (name: ReductionName, kind: ElementKind): FormTexts => {
  const { value, result } = t.reductions[name];
  return bothForms(name, {
    kind,
    params: [t.contribution(value)],
    returns: (vector) => t.reductionResult(result, vector),
  });
};

const scan = (name: ScanName, kind: ElementKind): FormTexts => {
  const { value, result, first } = t.scans[name];
  return bothForms(name, {
    kind,
    params: [t.contribution(value)],
    returns: (vector) => t.scanResult(result, first, vector),
  });
};

export const REDUCTION_FORM_TEXTS: FormTexts = {
  ...reduction('subgroupAdd', 'fiu32_f16'),
  ...reduction('subgroupMul', 'fiu32_f16'),
  ...reduction('subgroupMin', 'fiu32_f16'),
  ...reduction('subgroupMax', 'fiu32_f16'),
  ...reduction('subgroupAnd', 'iu32'),
  ...reduction('subgroupOr', 'iu32'),
  ...reduction('subgroupXor', 'iu32'),
  ...scan('subgroupExclusiveAdd', 'fiu32_f16'),
  ...scan('subgroupInclusiveAdd', 'fiu32_f16'),
  ...scan('subgroupExclusiveMul', 'fiu32_f16'),
  ...scan('subgroupInclusiveMul', 'fiu32_f16'),
};
