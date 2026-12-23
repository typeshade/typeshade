import type { Expression, Node } from 'typescript/ast';
import {
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isDoStatement,
  isExpression,
  isForStatement,
  isIdentifier,
  isNonNullExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isTypeAssertion,
  isWhileStatement,
} from 'typescript/ast/is';
import { untypedConstant } from '../../abstract-const/typed-node.js';

const DEPTH = 32;

function erased(e: Expression): Expression {
  let n = e;
  while (
    isParenthesizedExpression(n) ||
    isAsExpression(n) ||
    isSatisfiesExpression(n) ||
    isTypeAssertion(n) ||
    isNonNullExpression(n)
  ) {
    n = n.expression;
  }
  return n;
}

const mathMember = (e: Expression): string | undefined =>
  isPropertyAccessExpression(e) && isIdentifier(e.expression) && e.expression.text === 'Math'
    ? e.name.text
    : undefined;

export function isWrittenNumber(e: Expression, depth = 0): boolean {
  const n = erased(e);
  if (depth > DEPTH) return false;
  const next = (x: Expression): boolean => isWrittenNumber(x, depth + 1);
  if (isNumericLiteral(n) || mathMember(n) !== undefined) return true;
  if (isPrefixUnaryExpression(n)) return next(n.operand);
  if (isBinaryExpression(n)) return next(n.left) && next(n.right);
  if (isCallExpression(n)) {
    const member = mathMember(n.expression);
    return member !== undefined && member !== 'fround' && n.arguments.every(next);
  }
  const held = untypedConstant(n)?.initializer;
  return held !== undefined && next(held);
}

export function isInLoopCondition(comparison: Expression): boolean {
  let n: Node = comparison;
  while (isExpression(n.parent)) n = n.parent;
  const p = n.parent;
  if (isForStatement(p)) return p.condition === n;
  return (isWhileStatement(p) || isDoStatement(p)) && p.expression === n;
}
