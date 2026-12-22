import ts from 'typescript';
import type { ShaderType } from '../../../../core/ir/types.js';
import { bare } from '../../object-reference/places.js';
import { declarationOf } from '../closures.js';
import { unwrapParens } from './roots.js';

function writtenElements(list: ts.Node): readonly ts.Expression[] {
  if (ts.isArrayLiteralExpression(list)) return list.elements;
  if (!ts.isCallExpression(list) || !ts.isIdentifier(list.expression)) return [];
  const callee = list.expression;
  return callee.text === 'array' && declarationOf(callee) === undefined ? list.arguments : [];
}

export function writtenElement(
  list: ts.Expression | undefined,
  index: number,
): ts.Expression | undefined {
  if (list === undefined) return undefined;
  const upTo = writtenElements(unwrapParens(list)).slice(0, index + 1);
  return upTo.some(ts.isSpreadElement) ? undefined : upTo[index];
}

const TYPE_CONSTRUCTOR = /^(?:vec[234]|mat[234]x[234])/;

export function buildsFreshValueOfPattern(
  element: ts.Expression | undefined,
  type: ShaderType,
): boolean {
  if (element === undefined || (type.kind !== 'vec' && type.kind !== 'mat')) return false;
  const made = bare(element);
  if (!ts.isCallExpression(made) || !ts.isIdentifier(made.expression)) return false;
  const callee = made.expression;
  return TYPE_CONSTRUCTOR.test(callee.text) && declarationOf(callee) === undefined;
}
