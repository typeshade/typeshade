import { isUndecidedRead, quietDemands } from '../../use-inference.js';
import { abstractLiteralOf, isAbstractRead, isIntegerWrittenRead } from '../../abstract-const.js';
import ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import { i32T } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { foldConstComponents } from '../../loop-bound/const-components.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { retargetLit } from '../../numeric.js';
import {
  foldNumericLit,
  isIntegerLiteralTree,
  isKindlessBitwise,
  markKindlessLeaf,
  integerQuotientAt,
} from '../../lit-coerce.js';
import { besidePeer } from '../beside-peer.js';
import { foldF64ModuleConst } from '../../module-const-f64.js';
import { skipParens } from './parentheses.js';
import { intElem } from './operand-shapes.js';

export function pair(
  left: Expr,
  right: Expr,
  lNode: ts.Expression,
  rNode: ts.Expression,
): [Expr, Expr] {
  const beside = (e: Expr, node: ts.Expression, peer: Expr, peerNode: ts.Expression): Expr => {
    const retarget = () => besidePeer(peer, () => retargetLit(e, node, peer.type));
    return lendsNoType(peerNode) ? quietDemands(retarget) : retarget();
  };
  return [beside(left, lNode, right, rNode), beside(right, rNode, left, lNode)];
}

export function writtenIntegerOperand(node: ts.Expression): boolean {
  if (isIntegerLiteralTree(node) || isIntegerWrittenRead(node)) return true;
  const inner = ts.isParenthesizedExpression(node) ? node.expression : node;
  if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.MinusToken) {
    return writtenIntegerOperand(inner.operand);
  }
  const k = ts.isBinaryExpression(inner) ? inner.operatorToken.kind : undefined;
  return (
    ts.isBinaryExpression(inner) &&
    (k === ts.SyntaxKind.PercentToken ||
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken) &&
    writtenIntegerOperand(inner.left) &&
    writtenIntegerOperand(inner.right)
  );
}

export function bitOperandLeaf(expr: Expr, node: ts.Expression, scope: LoweringScope): Expr {
  if (isKindlessBitwise(expr) || !writtenIntegerOperand(node)) return expr;
  const inner = skipParens(node);
  if (ts.isNumericLiteral(inner) || isIntegerWrittenRead(inner)) return expr;
  if (ts.isPrefixUnaryExpression(inner) && ts.isNumericLiteral(skipParens(inner.operand))) {
    return expr;
  }
  const lit = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  const v =
    lit.op === 'lit' && typeof lit.value === 'number' ? lit.value : foldConstNumber(expr, scope);
  return v !== undefined && Number.isInteger(v)
    ? markKindlessLeaf({ op: 'lit', type: i32T, value: v })
    : expr;
}

export function integerOperand(expr: Expr, node: ts.Expression): Expr {
  void node;
  return integerQuotientAt(expr, i32T, true) ?? expr;
}

export function noKindOperand(expr: Expr, node: ts.Expression): boolean {
  return (
    isKindlessBitwise(expr) || (intElem(expr.type) === undefined && writtenIntegerOperand(node))
  );
}

function lendsNoType(node: ts.Expression): boolean {
  return isIntegerLiteralTree(node) || isAbstractRead(node) || isUndecidedRead(node);
}

export function divisorIsZero(e: Expr, scope: LoweringScope): boolean {
  if (scope.preservesConstantF32()) return foldF64ModuleConst(e, scope) === 0;
  const parts = foldConstComponents(e, scope);
  return parts !== undefined && parts.some((v) => v === 0);
}
