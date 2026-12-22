import { isUndecidedRead, quietDemands, undecidedIn } from '../../use-inference.js';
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
import { foldF64ModuleConst } from '../../module-const-f64.js';
import { skipParens } from './parentheses.js';
import { intElem } from './operand-shapes.js';

const SHIFTS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
]);

const pastInt32 = (at: ts.Node): boolean =>
  ts.isNumericLiteral(at)
    ? Number(at.text) > 2147483647
    : ts.forEachChild(at, (child) => pastInt32(child) || undefined) === true;

export function readsPastInt32(expr: Expr): boolean {
  return undecidedIn(expr).some(({ decl }) => pastInt32(decl));
}

export function pair(left: Expr, right: Expr, node: ts.BinaryExpression): [Expr, Expr] {
  const { left: lNode, right: rNode } = node;
  const freeAmount = SHIFTS.has(node.operatorToken.kind) && !readsPastInt32(right);
  return [
    lendsNoType(rNode)
      ? quietDemands(() => retargetLit(left, lNode, right.type))
      : retargetLit(left, lNode, right.type),
    freeAmount
      ? right
      : lendsNoType(lNode)
        ? quietDemands(() => retargetLit(right, rNode, left.type))
        : retargetLit(right, rNode, left.type),
  ];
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
