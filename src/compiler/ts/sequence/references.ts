import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { isNewObject, isObjectType } from '../new-object.js';
import { optionalInner } from '../optional.js';
import { placeOf } from './object-writes.js';

const REFERENCES = new WeakSet<Expr>();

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
  REFERENCES.add(value);
}

export function referenceIn(e: Expr): Expr | undefined {
  if (REFERENCES.has(e)) return e;
  return e.op === 'construct' && optionalInner(e.type) !== undefined
    ? e.args.find((a) => REFERENCES.has(a))
    : undefined;
}
