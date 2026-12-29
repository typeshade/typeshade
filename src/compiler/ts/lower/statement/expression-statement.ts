import { writtenText } from '../../written-context.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrayLiteralExpression,
  Expression,
  ExpressionStatement,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { lowerBarrierStatement } from '../barriers.js';
import { lowerMutatingCall } from '../class-methods/mutating.js';
import { lowerChainPrelude } from '../chains.js';
import { namesNoFunction } from '../expression-call/not-a-function.js';
import { isBarrierIntrinsic } from '../../../../core/intrinsics.js';
import { recordLoweredExpression } from '../../symbols.js';
import { lowerNullishAssign } from '../optional-values/nullish.js';
import { lowerExpression } from '../expression.js';
import { lowerCall } from '../expression-call.js';
import { lowerUpdate } from '../control/for-update.js';
import { refusedBySemantics } from '../../semantic.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { lowerHeldCallStatement } from '../../function-values/value.js';
import { unwrapParens } from './roots.js';
import { truncate } from './truncate.js';
import { assignOp, lowerAssignOp } from './compound-assign.js';
import { bitwiseAssignOp, lowerBitwiseAssignOp } from './bitwise-assign.js';
import { splitSwizzleWrite, lowerListAssign, lowerAssign } from './assign.js';
import { isLogicalAssignment, refuseReadOnlyLogicalAssign } from './logical-assign.js';

export function lowerExpressionStatement(
  node: ExpressionStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  return lowerExpressionAsStatement(node.expression, node, sourceFile, scope, diagnostics);
}

const isStep = (operator: SyntaxKind): boolean =>
  operator === SyntaxKind.PlusPlusToken || operator === SyntaxKind.MinusMinusToken;

export function lowerVoidArrowBody(
  body: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const expr = unwrapParens(body) as Expression;
  const statement =
    isCallExpression(expr) ||
    (isPrefixUnaryExpression(expr) && isStep(expr.operator)) ||
    isPostfixUnaryExpression(expr) ||
    (isBinaryExpression(expr) &&
      expr.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      expr.operatorToken.kind <= SyntaxKind.LastAssignment);
  if (!statement) {
    const value = lowerExpression(expr, sourceFile, scope, diagnostics);
    if (value === undefined || !scope.runsCode(value)) return [];
    const name = scope.defineTemp('_unused', value.type);
    return [withSpan({ s: 'let', name, expr: value }, sourceFile, body)];
  }
  const out: Stmt[] = [];
  if (isCallExpression(expr) && expr.expression.kind !== SyntaxKind.SuperKeyword) {
    const prelude = lowerChainPrelude(expr, sourceFile, scope, diagnostics);
    if (prelude === undefined) return [];
    if (prelude !== 'not-a-chain') out.push(...prelude);
  }
  const lowered = lowerExpressionAsStatement(expr, body, sourceFile, scope, diagnostics);
  if (lowered === undefined) return out;
  for (const one of Array.isArray(lowered) ? lowered : [lowered])
    out.push(withSpan(one, sourceFile, body));
  return out;
}

export function lowerExpressionAsStatement(
  expr: Expression,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  if (isIdentifier(expr) && expr.text === 'discard' && !scope.resolve('discard')) {
    return { s: 'discard' };
  }
  if (isCallExpression(expr)) {
    if (
      isIdentifier(expr.expression) &&
      isBarrierIntrinsic(expr.expression.text) &&
      scope.resolveCallee(expr.expression.text) === undefined &&
      !namesNoFunction(expr.expression, scope)
    ) {
      const barrier = lowerBarrierStatement(
        expr.expression.text,
        expr,
        sourceFile,
        scope,
        diagnostics,
      );
      if (barrier === undefined) return undefined;
      recordLoweredExpression(sourceFile, expr, barrier);
      return { s: 'call', expr: barrier };
    }
    const mutating = lowerMutatingCall(expr, sourceFile, scope, diagnostics);
    if (mutating !== 'not-a-mutating-call') return mutating;
    const held = lowerHeldCallStatement(expr, sourceFile, scope, diagnostics);
    if (held !== undefined) return held.stmt;
    const call = lowerCall(expr, sourceFile, scope, diagnostics);
    if (!call) return undefined;
    recordLoweredExpression(sourceFile, expr, call);
    if (call.op !== 'call') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${truncate(node.getText(sourceFile))}" builds a value and drops it. Only a function call may stand alone as a statement; assign the value or remove the line.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    return { s: 'call', expr: call };
  }
  if (isPrefixUnaryExpression(expr) || isPostfixUnaryExpression(expr)) {
    return lowerUpdate(expr, sourceFile, scope, diagnostics);
  }
  if (isBinaryExpression(expr) && expr.operatorToken.kind === SyntaxKind.EqualsToken) {
    if (isIdentifier(expr.left) && expr.left.text === '_' && scope.resolve('_') === undefined) {
      const dropped = lowerExpression(expr.right, sourceFile, scope, diagnostics);
      if (!dropped) return undefined;
      if (dropped.op !== 'call') {
        pushDiag(
          diagnostics,
          sourceFile,
          expr.right,
          `"_ = ..." drops the result of a call. "${truncate(expr.right.getText(sourceFile))}" ` +
            `is not one, so there is nothing to drop; remove the line.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      return { s: 'call', expr: dropped };
    }
    if (isArrayLiteralExpression(unwrapParens(expr.left)))
      return lowerListAssign(
        unwrapParens(expr.left) as ArrayLiteralExpression,
        expr.right,
        sourceFile,
        scope,
        diagnostics,
      );
    return splitSwizzleWrite(
      lowerAssign(expr.left, expr.right, sourceFile, scope, diagnostics),
      scope,
    );
  }
  if (isBinaryExpression(expr)) {
    if (expr.operatorToken.kind === SyntaxKind.QuestionQuestionEqualsToken) {
      return lowerNullishAssign(expr, sourceFile, scope, diagnostics);
    }
    const bop = assignOp(expr.operatorToken.kind);
    if (bop !== undefined)
      return splitSwizzleWrite(
        lowerAssignOp(expr.left, bop, expr.right, sourceFile, scope, diagnostics),
        scope,
      );
    const bit = bitwiseAssignOp(expr.operatorToken.kind);
    if (bit !== undefined)
      return splitSwizzleWrite(
        lowerBitwiseAssignOp(expr.left, bit, expr.right, sourceFile, scope, diagnostics),
        scope,
      );
    if (
      isLogicalAssignment(expr.operatorToken.kind) &&
      refuseReadOnlyLogicalAssign(expr.left, sourceFile, scope, diagnostics)
    ) {
      return undefined;
    }
    if (expr.operatorToken.kind === SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'Unsigned right shift >>>= is not supported.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
  }
  if (refusedBySemantics(expr)) return undefined;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `Unsupported expression statement "${truncate(writtenText(node))}".`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}
