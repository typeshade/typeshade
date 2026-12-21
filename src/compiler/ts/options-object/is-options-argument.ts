import { ts } from '../api/index.js';
import { declarationOf } from './declared.js';
import { gatherType } from './gather.js';
import { NO_BINDINGS } from './types.js';
import { UTILITY_TYPES } from './utility-types.js';

function isUndeclaredName(type: ts.TypeNode): boolean {
  let at = type;
  while (ts.isParenthesizedTypeNode(at)) at = at.type;
  if (!ts.isTypeReferenceNode(at)) return false;
  if (!ts.isIdentifier(at.typeName)) return true;
  const name = at.typeName.text;
  return declarationOf(at.getSourceFile(), name) === undefined && !UTILITY_TYPES.has(name);
}

export function isOptionsArgument(type: ts.TypeNode): boolean {
  const { members, refusal } = gatherType(type, NO_BINDINGS, []);
  if (members.length > 0 || refusal === undefined) return true;
  if (refusal.kind === 'notObject' || refusal.kind === 'undeclared') return false;
  return refusal.kind !== 'unsupported' || !isUndeclaredName(type);
}
