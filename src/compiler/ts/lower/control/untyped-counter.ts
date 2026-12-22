// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, VariableDeclaration } from 'typescript/ast';
import {
  isBinaryExpression,
  isForStatement,
  isIdentifier,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { provenTyped } from '../../abstract-const.js';
import { carriedParts } from '../../abstract-const/carried-parts.js';
import { constantTripCount } from '../../abstract-const/trip-count.js';
import { writtenNumber } from '../../abstract-const/written-syntax.js';
import type { LoweringScope } from '../../context.js';
import { isIntScalar } from '../../lit-coerce.js';
import { stripParens } from '../../select-arms.js';
import { declarationOf } from '../closures.js';
import { F32_EXACT_INTEGER } from '../counter-value.js';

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

function staysExactInF32(initializer: Expression, loop: Node): boolean {
  const start = writtenNumber(initializer);
  const trips = isForStatement(loop) ? constantTripCount(loop) : undefined;
  if (start === undefined || trips === undefined) return false;
  return Math.abs(start) <= F32_EXACT_INTEGER && start + trips <= F32_EXACT_INTEGER;
}

export function markUntypedCounter(decl: VariableDeclaration, scope: LoweringScope): void {
  if (!isIdentifier(decl.name) || decl.type !== undefined || decl.initializer === undefined) return;
  const bound = scope.resolve(decl.name.text);
  if (bound?.kind !== 'local' || !isIntScalar(bound.type) || statesType(decl.initializer)) return;
  const exactInF32 = staysExactInF32(decl.initializer, decl.parent.parent);
  (bound as { untypedCounter?: { exactInF32: boolean } }).untypedCounter = { exactInF32 };
}
