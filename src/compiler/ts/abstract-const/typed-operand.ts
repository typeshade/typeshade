import { incongruentReading, sharesExactLowBits } from './exact-product.js';
import {
  AGREEING,
  CONGRUENT,
  INCONGRUENT,
  UNPROVEN,
  EXACT_CONGRUENT,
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
  const shifted = tree.every(sharesExactLowBits) ? EXACT_CONGRUENT : CONGRUENT;
  return tree.every(isInt32Tree) ? { ...shifted, oneValue: true } : shifted;
}

export function pastTreeBesideI32(tree: readonly Reading[], bitOperator: boolean): Reading {
  if (!bitOperator) return UNPROVEN;
  if (tree.every(sharesLowBits)) return { ...UNPROVEN, oneValue: true };
  return tree.every(sharesExactLowBits) ? AGREEING : UNPROVEN;
}

export const withoutOneValue = (x: Reading): Reading => ({ ...x, oneValue: false });
