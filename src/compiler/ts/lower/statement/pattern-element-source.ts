import type { Expression, Node } from 'typescript/ast';
import { isArrayLiteralExpression, isSpreadElement } from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { bare } from '../../object-reference/places.js';
import { unwrapParens } from './roots.js';
import { callsConstructor } from '../../abstract-const/constructor-callee.js';

function writtenElements(list: Node): readonly Expression[] {
  if (isArrayLiteralExpression(list)) return list.elements;
  return callsConstructor(list, /^array$/) ? list.arguments : [];
}

export function writtenElement(
  list: Expression | undefined,
  index: number,
): Expression | undefined {
  if (list === undefined) return undefined;
  const upTo = writtenElements(unwrapParens(list)).slice(0, index + 1);
  return upTo.some(isSpreadElement) ? undefined : upTo[index];
}

const TYPE_CONSTRUCTOR = /^(?:vec[234]|mat[234]x[234])/;

export function buildsFreshValueOfPattern(
  element: Expression | undefined,
  type: ShaderType,
): boolean {
  if (element === undefined || (type.kind !== 'vec' && type.kind !== 'mat')) return false;
  return callsConstructor(bare(element), TYPE_CONSTRUCTOR);
}
