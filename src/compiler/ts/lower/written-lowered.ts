import type { Expression } from 'typescript/ast';
import {
  isElementAccessExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import type { WrittenInteger } from '../abstract-const/written-readings.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { declaredNamed, structShape } from './written-members.js';
import { shapeOfType, type WrittenShape } from './written-shape.js';

export function structOfLowered(node: Expression): WrittenShape | undefined {
  const type = loweredTypeOf(node.getSourceFile(), node);
  if (type?.kind !== 'struct') return undefined;
  const declared = declaredNamed(type.name, node);
  if (declared === undefined) return undefined;
  return isTypeAliasDeclaration(declared)
    ? shapeOfType(declared.type)
    : structShape(type.name, declared, new Map(), 0);
}

export function atomicElementOf(node: Expression): WrittenInteger | undefined {
  const t = loweredTypeOf(node.getSourceFile(), node);
  return t?.kind === 'atomic' && (t.elem === 'u32' || t.elem === 'i32') ? t.elem : undefined;
}

const integerOf = (node: Expression): WrittenInteger | undefined => {
  const t = loweredTypeOf(node.getSourceFile(), node);
  const kind = t?.kind === 'vec' ? t.elem : t?.kind;
  return kind === 'u32' || kind === 'i32' ? kind : undefined;
};

const isVector = (node: Expression): boolean =>
  loweredTypeOf(node.getSourceFile(), node)?.kind === 'vec';

export function vectorStored(
  target: Expression,
  value: Expression,
):
  | { readonly vector: Expression; readonly type: WrittenInteger; readonly whole: boolean }
  | undefined {
  let t = target;
  while (isParenthesizedExpression(t) || isNonNullExpression(t)) t = t.expression;
  const part =
    (isPropertyAccessExpression(t) || isElementAccessExpression(t)) && isVector(t.expression)
      ? t.expression
      : undefined;
  const vector = part ?? (isVector(t) ? t : undefined);
  if (vector === undefined || isVector(value)) return undefined;
  const type = integerOf(vector);
  return type === undefined ? undefined : { vector, type, whole: part === undefined };
}
