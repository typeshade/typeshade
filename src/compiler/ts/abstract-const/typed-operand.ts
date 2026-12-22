import { incongruentReading } from './exact-product.js';
import {
  AGREEING,
  AGREEING_ALONE,
  CONGRUENT,
  INCONGRUENT,
  UNPROVEN,
  exactSigned,
  pastInt32,
  type Reading,
} from './reading.js';

const wrapsToInt32 = (x: Reading): boolean => x.signed === true && x.u32 === (x.ts | 0);

const sharesLowBits = (x: Reading): boolean =>
  x.unknown !== true && x.unproven !== true && !incongruentReading(x);

export function treeShiftedByTyped(tree: readonly Reading[], leftShift: boolean): Reading {
  if (tree.some(incongruentReading)) return INCONGRUENT;
  if (tree.every((x) => !x.tree || (leftShift ? wrapsToInt32(x) : exactSigned(x)))) return AGREEING;
  return leftShift ? CONGRUENT : UNPROVEN;
}

export function wrappedTreeBesideI32(
  tree: readonly Reading[],
  bitOperator: boolean,
): Reading | undefined {
  if (!tree.some(pastInt32)) return undefined;
  return bitOperator && tree.every(sharesLowBits) ? AGREEING_ALONE : UNPROVEN;
}
