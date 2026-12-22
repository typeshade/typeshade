import { isUndecidedRead, quietDemands } from '../../use-inference.js';
import { abstractLiteralOf, isAbstractRead, isIntegerWrittenRead } from '../../abstract-const.js';
import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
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

export function pair(left: Expr, right: Expr, lNode: Expression, rNode: Expression): [Expr, Expr] {
  const beside = (e: Expr, node: Expression, peer: Expr, peerNode: Expression): Expr => {
    const retarget = () => besidePeer(peer, () => retargetLit(e, node, peer.type));
    return lendsNoType(peerNode) ? quietDemands(retarget) : retarget();
  };
  return [beside(left, lNode, right, rNode), beside(right, rNode, left, lNode)];
}

export function writtenIntegerOperand(node: Expression): boolean {
  if (isIntegerLiteralTree(node) || isIntegerWrittenRead(node)) return true;
  const inner = isParenthesizedExpression(node) ? node.expression : node;
  if (isPrefixUnaryExpression(inner) && inner.operator === SyntaxKind.MinusToken) {
    return writtenIntegerOperand(inner.operand);
  }
  const k = isBinaryExpression(inner) ? inner.operatorToken.kind : undefined;
  return (
    isBinaryExpression(inner) &&
    (k === SyntaxKind.PercentToken ||
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken) &&
    writtenIntegerOperand(inner.left) &&
    writtenIntegerOperand(inner.right)
  );
}

export function bitOperandLeaf(expr: Expr, node: Expression, scope: LoweringScope): Expr {
  if (isKindlessBitwise(expr) || !writtenIntegerOperand(node)) return expr;
  const inner = skipParens(node);
  if (isNumericLiteral(inner) || isIntegerWrittenRead(inner)) return expr;
  if (isPrefixUnaryExpression(inner) && isNumericLiteral(skipParens(inner.operand))) {
    return expr;
  }
  const lit = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  const v =
    lit.op === 'lit' && typeof lit.value === 'number' ? lit.value : foldConstNumber(expr, scope);
  return v !== undefined && Number.isInteger(v)
    ? markKindlessLeaf({ op: 'lit', type: i32T, value: v })
    : expr;
}

export function integerOperand(expr: Expr, node: Expression): Expr {
  void node;
  return integerQuotientAt(expr, i32T, true) ?? expr;
}

export function noKindOperand(expr: Expr, node: Expression): boolean {
  return (
    isKindlessBitwise(expr) || (intElem(expr.type) === undefined && writtenIntegerOperand(node))
  );
}

function lendsNoType(node: Expression): boolean {
  return isIntegerLiteralTree(node) || isAbstractRead(node) || isUndecidedRead(node);
}

export function divisorIsZero(e: Expr, scope: LoweringScope): boolean {
  if (scope.preservesConstantF32()) return foldF64ModuleConst(e, scope) === 0;
  const parts = foldConstComponents(e, scope);
  return parts !== undefined && parts.some((v) => v === 0);
}
