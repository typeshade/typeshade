import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { type FuncDecl, type Stmt } from '../../../../core/ir/nodes.js';
import { voidT, type ShaderType } from '../../../../core/ir/types.js';
import { hasNoWrittenResult, isIntegerWrittenRead } from '../../abstract-const.js';
import { LoweringScope } from '../../context.js';
import { reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import { retargetIntegerSelection } from '../../retarget-integer-selection.js';
import { isIntegerWrittenValue } from '../../integer-literal-tree.js';
import { type TsCompilerDiagnostic } from '../../diagnostic.js';
import { withSpan } from '../../span.js';
import { noteCallerDecided, readsUndecided } from '../../use-inference.js';
import { lowerVoidArrowBody } from '../statement/expression-statement.js';
import { skipParens } from '../function/return-checks.js';
import { givesNothing, runForEffect } from '../statement/effect-only.js';
import { callsVoidFunction } from '../calls-void-function.js';
import { noteFirstResultOrigin } from '../../chosen-f32/origin.js';
import { untypedOrigin } from '../../chosen-f32/declared.js';
import { lowerIntoPlace } from '../counter-reading.js';

export function inferredArrowValue(
  expr: Expression,
  stub: FuncDecl,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const bare = skipParens(expr);
  const statement = isPrefixUnaryExpression(bare)
    ? bare.operator === SyntaxKind.PlusPlusToken || bare.operator === SyntaxKind.MinusMinusToken
    : isPostfixUnaryExpression(bare) ||
      (isBinaryExpression(bare) &&
        bare.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        bare.operatorToken.kind <= SyntaxKind.LastAssignment) ||
      (isCallExpression(bare) && callsVoidFunction(bare, sourceFile, scope, diagnostics));
  if (statement) {
    (stub as { ret: ShaderType }).ret = voidT;
    return lowerVoidArrowBody(expr, sourceFile, scope, diagnostics);
  }
  const lowered = scope.lower.expression(expr, sourceFile, scope, diagnostics);
  if (!lowered) return [];
  if (
    isArrowFunction(expr.parent) &&
    (isIntegerWrittenValue(expr) || isIntegerWrittenRead(expr) || readsUndecided(lowered))
  ) {
    noteCallerDecided(sourceFile, expr.parent);
  }
  (stub as { ret: ShaderType }).ret = lowered.type;
  noteFirstResultOrigin(stub, untypedOrigin(lowered, expr, scope));
  if (givesNothing(lowered.type)) {
    (stub as { ret: ShaderType }).ret = voidT;
    return runForEffect(lowered, scope).map((s) => withSpan(s, sourceFile, expr));
  }
  return [withSpan({ s: 'return', expr: lowered }, sourceFile, expr)];
}

export function lowerArrowValue(
  expr: Expression,
  stub: FuncDecl,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const lowered = lowerIntoPlace(expr, stub.ret, sourceFile, scope, diagnostics);
  if (!lowered) return [];
  if (isArrowFunction(expr.parent) && hasNoWrittenResult(expr.parent, sourceFile))
    noteFirstResultOrigin(stub, untypedOrigin(lowered, expr, scope));
  const retargeted = retargetIntLitCtx(
    retargetIntegerSelection(lowered, expr, stub.ret),
    expr,
    stub.ret,
  );
  const ret = reportIntLitRange(retargeted, expr, stub.ret, sourceFile, diagnostics) ?? retargeted;
  return [withSpan({ s: 'return', expr: ret }, sourceFile, expr)];
}
