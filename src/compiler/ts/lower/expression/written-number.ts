import ts from 'typescript';
import { untypedConstant } from '../../abstract-const/typed-node.js';

const DEPTH = 32;

function erased(e: ts.Expression): ts.Expression {
  let n = e;
  while (
    ts.isParenthesizedExpression(n) ||
    ts.isAsExpression(n) ||
    ts.isSatisfiesExpression(n) ||
    ts.isTypeAssertionExpression(n) ||
    ts.isNonNullExpression(n)
  ) {
    n = n.expression;
  }
  return n;
}

const mathMember = (e: ts.Expression): string | undefined =>
  ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'Math'
    ? e.name.text
    : undefined;

export function isWrittenNumber(e: ts.Expression, depth = 0): boolean {
  const n = erased(e);
  if (depth > DEPTH) return false;
  const next = (x: ts.Expression): boolean => isWrittenNumber(x, depth + 1);
  if (ts.isNumericLiteral(n) || mathMember(n) !== undefined) return true;
  if (ts.isPrefixUnaryExpression(n)) return next(n.operand);
  if (ts.isBinaryExpression(n)) return next(n.left) && next(n.right);
  if (ts.isCallExpression(n)) {
    const member = mathMember(n.expression);
    return member !== undefined && member !== 'fround' && n.arguments.every(next);
  }
  const held = untypedConstant(n)?.initializer;
  return held !== undefined && next(held);
}

export function isLoopCondition(comparison: ts.Node): boolean {
  let n = comparison;
  while (
    ts.isParenthesizedExpression(n.parent) ||
    ts.isPrefixUnaryExpression(n.parent) ||
    ts.isBinaryExpression(n.parent)
  ) {
    n = n.parent;
  }
  const p = n.parent;
  if (ts.isForStatement(p)) return p.condition === n;
  return (ts.isWhileStatement(p) || ts.isDoStatement(p)) && p.expression === n;
}
