import ts from 'typescript';
import type { WrittenInteger } from '../abstract-const/written-readings.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { declaredNamed, structShape } from './written-members.js';
import { shapeOfType, type WrittenShape } from './written-shape.js';

export function structOfLowered(node: ts.Expression): WrittenShape | undefined {
  const type = loweredTypeOf(node.getSourceFile(), node);
  if (type?.kind !== 'struct') return undefined;
  const declared = declaredNamed(type.name, node);
  if (declared === undefined) return undefined;
  return ts.isTypeAliasDeclaration(declared)
    ? shapeOfType(declared.type)
    : structShape(type.name, declared, new Map(), 0);
}

export function atomicElementOf(node: ts.Expression): WrittenInteger | undefined {
  const t = loweredTypeOf(node.getSourceFile(), node);
  return t?.kind === 'atomic' && (t.elem === 'u32' || t.elem === 'i32') ? t.elem : undefined;
}

const integerOf = (node: ts.Expression): WrittenInteger | undefined => {
  const t = loweredTypeOf(node.getSourceFile(), node);
  const kind = t?.kind === 'vec' ? t.elem : t?.kind;
  return kind === 'u32' || kind === 'i32' ? kind : undefined;
};

const isVector = (node: ts.Expression): boolean =>
  loweredTypeOf(node.getSourceFile(), node)?.kind === 'vec';

export function vectorStored(
  target: ts.Expression,
  value: ts.Expression,
):
  | { readonly vector: ts.Expression; readonly type: WrittenInteger; readonly whole: boolean }
  | undefined {
  let t = target;
  while (ts.isParenthesizedExpression(t) || ts.isNonNullExpression(t)) t = t.expression;
  const part =
    (ts.isPropertyAccessExpression(t) || ts.isElementAccessExpression(t)) && isVector(t.expression)
      ? t.expression
      : undefined;
  const vector = part ?? (isVector(t) ? t : undefined);
  if (vector === undefined || isVector(value)) return undefined;
  const type = integerOf(vector);
  return type === undefined ? undefined : { vector, type, whole: part === undefined };
}
