import { isUndecidedRead, quietDemands } from '../../use-inference.js';
import { abstractLiteralOf, isAbstractRead, isIntegerWrittenRead } from '../../abstract-const.js';
import ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import { i32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { constF32OutOfRange, foldConstComponents, foldConstNumber } from '../../loop-bound.js';
import { retargetLit } from '../../numeric.js';
import {
  foldNumericLit,
  isIntegerLiteralTree,
  isKindlessBitwise,
  markKindlessLeaf,
  integerQuotientAt,
} from '../../lit-coerce.js';
import { foldF64ModuleConst } from '../../module-const-f64.js';
import { pushDiag } from '../push-diag.js';
import { TS_CODES } from '../../codes.js';
import { f32RangeSentence } from '../const-call.js';
import { skipParens } from './parentheses.js';
import { intElem } from './operand-shapes.js';

export function pair(
  left: Expr,
  right: Expr,
  lNode: ts.Expression,
  rNode: ts.Expression,
): [Expr, Expr] {
  return [
    lendsNoType(rNode)
      ? quietDemands(() => retargetLit(left, lNode, right.type))
      : retargetLit(left, lNode, right.type),
    lendsNoType(lNode)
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

export function moduleDivisorIsZero(e: Expr, scope: LoweringScope): boolean {
  return scope.moduleScopeKind() !== undefined && divisorIsZero(e, scope);
}

export function refuseF32OutOfRange(
  e: Expr,
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const v = scope.moduleScopeKind() !== undefined ? constF32OutOfRange(e, scope) : undefined;
  if (v === undefined) return e;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    f32RangeSentence(node.getText(sourceFile), v),
    TS_CODES.TYPE_MISMATCH,
  );
  return undefined;
}
