import type { FormTexts } from '../types.js';
import { bothForms } from './forms.js';
import type { ElementKind } from './forms.js';

const reduction = (
  name: string,
  kind: ElementKind,
  contribution: string,
  result: string,
): FormTexts =>
  bothForms(name, {
    kind,
    componentwise: true,
    params: [`${contribution} Each active lane of the subgroup gives one.`],
    returns: `${result} Every active lane gets the same result. Its type is the type of \`value\`.`,
  });

const scan = (
  name: string,
  kind: ElementKind,
  contribution: string,
  result: string,
  first: string,
): FormTexts =>
  bothForms(name, {
    kind,
    componentwise: true,
    params: [`${contribution} Each active lane of the subgroup gives one.`],
    returns: `${result} ${first} Its type is the type of \`value\`.`,
  });

export const REDUCTION_FORM_TEXTS: FormTexts = {
  ...reduction(
    'subgroupAdd',
    'fiu32_f16',
    'The value that this lane adds to the sum.',
    'The sum of `value` over the active lanes of the subgroup.',
  ),
  ...reduction(
    'subgroupMul',
    'fiu32_f16',
    'The value that this lane multiplies into the product.',
    'The product of `value` over the active lanes of the subgroup.',
  ),
  ...reduction(
    'subgroupMin',
    'fiu32_f16',
    'The value that this lane gives to the minimum.',
    'The least `value` over the active lanes of the subgroup.',
  ),
  ...reduction(
    'subgroupMax',
    'fiu32_f16',
    'The value that this lane gives to the maximum.',
    'The greatest `value` over the active lanes of the subgroup.',
  ),
  ...reduction(
    'subgroupAnd',
    'iu32',
    'The bits that this lane combines with the bitwise AND.',
    'The bitwise AND of `value` over the active lanes of the subgroup.',
  ),
  ...reduction(
    'subgroupOr',
    'iu32',
    'The bits that this lane combines with the bitwise OR.',
    'The bitwise OR of `value` over the active lanes of the subgroup.',
  ),
  ...reduction(
    'subgroupXor',
    'iu32',
    'The bits that this lane combines with the bitwise XOR.',
    'The bitwise XOR of `value` over the active lanes of the subgroup.',
  ),
  ...scan(
    'subgroupExclusiveAdd',
    'fiu32_f16',
    'The value that this lane adds to the running sum.',
    'The sum of `value` over the active lanes before this lane.',
    'The first active lane gets 0.',
  ),
  ...scan(
    'subgroupInclusiveAdd',
    'fiu32_f16',
    'The value that this lane adds to the running sum.',
    'The sum of `value` over the active lanes up to and including this lane.',
    'The first active lane gets its own `value`.',
  ),
  ...scan(
    'subgroupExclusiveMul',
    'fiu32_f16',
    'The value that this lane multiplies into the running product.',
    'The product of `value` over the active lanes before this lane.',
    'The first active lane gets 1.',
  ),
  ...scan(
    'subgroupInclusiveMul',
    'fiu32_f16',
    'The value that this lane multiplies into the running product.',
    'The product of `value` over the active lanes up to and including this lane.',
    'The first active lane gets its own `value`.',
  ),
};
