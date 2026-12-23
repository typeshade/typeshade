import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { isNewObject, isObjectType } from '../new-object.js';
import { optionalInner } from '../optional.js';
import { placeOf } from './object-writes.js';

const REFERENCE: unique symbol = Symbol('reference to an object');

const isReference = (e: Expr): boolean => REFERENCE in e;

export function noteReference(
  value: Expr,
  written: Expression | undefined,
  sourceFile: SourceFile,
): void {
  if (!isObjectType(value.type)) return;
  if (value.op === 'construct' && optionalInner(value.type) !== undefined)
    for (const held of value.args) noteReference(held, written, sourceFile);
  if (placeOf(value) === undefined) return;
  if (written !== undefined && isNewObject(written, sourceFile, value.type)) return;
  (value as Expr & { [REFERENCE]?: true })[REFERENCE] = true;
}

export function referenceIn(e: Expr): Expr | undefined {
  if (isReference(e)) return e;
  return e.op === 'construct' && optionalInner(e.type) !== undefined
    ? e.args.find(isReference)
    : undefined;
}
