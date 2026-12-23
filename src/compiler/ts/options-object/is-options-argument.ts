import type { TypeNode } from 'typescript/ast';
import { isIdentifier, isParenthesizedTypeNode, isTypeReferenceNode } from 'typescript/ast/is';
import { declarationOf } from './declared.js';
import { gatherType } from './gather.js';
import { NO_BINDINGS } from './types.js';
import { UTILITY_TYPES } from './utility-types.js';

function isUndeclaredName(type: TypeNode): boolean {
  let at = type;
  while (isParenthesizedTypeNode(at)) at = at.type;
  if (!isTypeReferenceNode(at)) return false;
  if (!isIdentifier(at.typeName)) return true;
  const name = at.typeName.text;
  return declarationOf(at.getSourceFile(), name) === undefined && !UTILITY_TYPES.has(name);
}

export function isOptionsArgument(type: TypeNode): boolean {
  const { members, refusal } = gatherType(type, NO_BINDINGS, []);
  if (members.length > 0 || refusal === undefined) return true;
  if (refusal.kind === 'notObject' || refusal.kind === 'undeclared') return false;
  return refusal.kind !== 'unsupported' || !isUndeclaredName(type);
}
