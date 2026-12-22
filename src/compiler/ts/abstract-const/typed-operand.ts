import { incongruentReading } from './exact-product.js';
import {
  AGREEING,
  CONGRUENT,
  INCONGRUENT,
  UNPROVEN,
  exactSigned,
  type Reading,
} from './reading.js';

const sharesLowBits = (x: Reading): boolean =>
  x.unknown !== true && x.unproven !== true && !incongruentReading(x);

const isInt32Tree = (x: Reading): boolean => !x.tree || (x.signed === true && sharesLowBits(x));

export function treeShiftedByTyped(tree: readonly Reading[], leftShift: boolean): Reading {
  if (tree.some(incongruentReading)) return INCONGRUENT;
  if (tree.every((x) => !x.tree || exactSigned(x))) return AGREEING;
  if (!leftShift) return UNPROVEN;
  return tree.every(isInt32Tree) ? { ...CONGRUENT, oneValue: true } : CONGRUENT;
}

export const pastTreeBesideI32 = (tree: readonly Reading[], bitOperator: boolean): Reading =>
  bitOperator && tree.every(sharesLowBits) ? { ...UNPROVEN, oneValue: true } : UNPROVEN;

export const withoutOneValue = (x: Reading): Reading => ({ ...x, oneValue: false });
