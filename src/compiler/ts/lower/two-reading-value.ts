// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { Reading } from '../abstract-const/reading.js';
import type { TwoReadings } from '../abstract-const/readings-refusals.js';
import { readingsAtType, type WrittenInteger } from '../abstract-const/written-readings.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';

export interface Differing {
  readonly type: WrittenInteger;
  readonly readings: TwoReadings;
}

function integerOf(node: ts.Expression): WrittenInteger | 'other' | undefined {
  const t = loweredTypeOf(node.getSourceFile(), node);
  const kind =
    t?.kind === 'vec' || t?.kind === 'array' ? t.elem : t?.kind === 'scalar' ? t.scalar : undefined;
  const name = typeof kind === 'object' ? (kind.kind === 'scalar' ? kind.scalar : undefined) : kind;
  if (name === 'u32' || name === 'i32') return name;
  return name === undefined ? undefined : 'other';
}

export function differingAt(xs: readonly Reading[], node: ts.Expression): Differing | undefined {
  const trees = xs.filter((x) => x.tree && x.agreeing !== true);
  if (trees.length === 0) return undefined;
  const lowered = integerOf(node);
  if (lowered === 'other') return undefined;
  const type = lowered ?? (trees.every((x) => x.signed === true) ? 'i32' : 'u32');
  const readings = readingsAtType(trees, type);
  return readings === undefined ? undefined : { type, readings };
}
