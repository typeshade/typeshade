// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { Expression, VariableDeclaration } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { provenTyped } from '../../abstract-const.js';
import { carriedParts } from '../../abstract-const/carried-parts.js';
import type { LoweringScope } from '../../context.js';
import { isIntScalar } from '../../lit-coerce.js';
import { stripParens } from '../../select-arms.js';
import { declarationOf } from '../closures.js';

function statesType(node: Expression): boolean {
  const start = stripParens(node);
  if (isPrefixUnaryExpression(start)) return statesType(start.operand);
  if (isBinaryExpression(start)) return statesType(start.left) || statesType(start.right);
  const carried = carriedParts(start);
  if (carried !== undefined) return carried.some(statesType);
  if (isPropertyAccessExpression(start) && start.name.text === 'length') return false;
  const declared = isIdentifier(start) ? declarationOf(start) : undefined;
  if (declared !== undefined && isVariableDeclaration(declared)) {
    if (declared.type === undefined && declared.initializer !== undefined) {
      return statesType(declared.initializer);
    }
  }
  return provenTyped(start);
}

export function markUntypedCounter(decl: VariableDeclaration, scope: LoweringScope): void {
  if (!isIdentifier(decl.name) || decl.type !== undefined || decl.initializer === undefined) return;
  const bound = scope.resolve(decl.name.text);
  if (bound?.kind !== 'local' || !isIntScalar(bound.type) || statesType(decl.initializer)) return;
  (bound as { untypedCounter?: true }).untypedCounter = true;
}
