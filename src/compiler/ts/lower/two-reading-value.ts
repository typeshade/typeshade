// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import type { Expression, Identifier, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isExpression,
  isFunctionExpression,
  isIdentifier,
  isParameterDeclaration,
} from 'typescript/ast/is';
import { readingsFrom } from '../abstract-const.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { parameterSources } from '../abstract-const/parameter-sources.js';
import { writtenBitTree } from '../abstract-const/written-syntax.js';
import type { Reading } from '../abstract-const/reading.js';
import type { TwoReadings } from '../abstract-const/readings-refusals.js';
import { readingsAtType, type WrittenInteger } from '../abstract-const/written-readings.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { callsConstructor } from '../abstract-const/constructor-callee.js';

export interface Differing {
  readonly type: WrittenInteger;
  readonly readings: TwoReadings;
}

function integerOf(node: Expression): WrittenInteger | 'other' | undefined {
  const t = loweredTypeOf(node.getSourceFile(), node);
  if (t === undefined || t.kind === 'struct') return undefined;
  const element = t.kind === 'vec' || t.kind === 'array' ? t.elem : t;
  const name =
    typeof element === 'string' ? element : element.kind === 'scalar' ? element.scalar : undefined;
  return name === 'u32' || name === 'i32' ? name : 'other';
}

export function differingAt(xs: readonly Reading[], node: Expression): Differing | undefined {
  const trees = xs.filter((x) => x.tree && x.agreeing !== true);
  if (trees.length === 0) return undefined;
  const lowered = integerOf(node);
  if (lowered === 'other') return undefined;
  const type = lowered ?? (trees.every((x) => x.signed === true) ? 'i32' : 'u32');
  const readings = readingsAtType(trees, type);
  return readings === undefined ? undefined : { type, readings };
}

const isContextParameter = (node: Identifier): boolean => {
  const d = declarationOf(node.text, node);
  if (d === undefined || !isParameterDeclaration(d) || d.type !== undefined) return false;
  const f = d.parent;
  return (
    (isArrowFunction(f) || isFunctionExpression(f)) &&
    loweredTypeOf(node.getSourceFile(), node)?.kind === 'scalar' &&
    parameterSources(d, node.getSourceFile()) === 'escapes'
  );
};

export function readsOnlyContextParameters(node: Expression): boolean {
  let found = false;
  const visit = (n: Node): boolean => {
    if (callsConstructor(n, /^(u32|i32)$/)) return true;
    if (isExpression(n) && writtenBitTree(n)) return false;
    if (isIdentifier(n)) {
      if (isContextParameter(n)) return (found = true);
      return differingAt(readingsFrom(n), n) === undefined;
    }
    return n.forEachChild((c) => (visit(c) ? undefined : true)) !== true;
  };
  return visit(node) && found;
}
