import ts from 'typescript';
import { type FuncDecl, type Stmt } from '../../../../core/ir/nodes.js';
import { voidT, type ShaderType } from '../../../../core/ir/types.js';
import { isIntegerWrittenRead } from '../../abstract-const.js';
import { LoweringScope } from '../../context.js';
import { reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import { retargetIntegerSelection } from '../../retarget-integer-selection.js';
import { isIntegerWrittenValue } from '../../integer-literal-tree.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { type TsCompilerDiagnostic } from '../../diagnostic.js';
import { withSpan } from '../../span.js';
import { noteCallerDecided, readsUndecided } from '../../use-inference.js';
import { lowerVoidArrowBody } from '../statement/expression-statement.js';
import { skipParens } from '../function/return-checks.js';
import { callsVoidFunction } from '../calls-void-function.js';
import { noteFirstResultOrigin } from '../../chosen-f32/origin.js';
import { untypedOrigin } from '../../chosen-f32/declared.js';
import { statesNoGpuType } from '../../chosen-f32/number-type.js';

export function inferredArrowValue(
  expr: ts.Expression,
  stub: FuncDecl,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const bare = skipParens(expr);
  const statement = ts.isPrefixUnaryExpression(bare)
    ? bare.operator === ts.SyntaxKind.PlusPlusToken ||
      bare.operator === ts.SyntaxKind.MinusMinusToken
    : ts.isPostfixUnaryExpression(bare) ||
      (ts.isBinaryExpression(bare) &&
        bare.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        bare.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
      (ts.isCallExpression(bare) && callsVoidFunction(bare, sourceFile, scope, diagnostics));
  if (statement) {
    (stub as { ret: ShaderType }).ret = voidT;
    return lowerVoidArrowBody(expr, sourceFile, scope, diagnostics);
  }
  const lowered = scope.lower.expression(expr, sourceFile, scope, diagnostics);
  if (!lowered) return [];
  if (
    ts.isArrowFunction(expr.parent) &&
    (isIntegerWrittenValue(expr) || isIntegerWrittenRead(expr) || readsUndecided(lowered))
  ) {
    noteCallerDecided(sourceFile, expr.parent);
  }
  (stub as { ret: ShaderType }).ret = lowered.type;
  noteFirstResultOrigin(stub, untypedOrigin(lowered, expr, scope));
  if (typeKey(lowered.type) === 'void') {
    return lowered.op === 'call' ? [withSpan({ s: 'call', expr: lowered }, sourceFile, expr)] : [];
  }
  return [withSpan({ s: 'return', expr: lowered }, sourceFile, expr)];
}

export function lowerArrowValue(
  expr: ts.Expression,
  stub: FuncDecl,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const lowered = scope.lower.expression(expr, sourceFile, scope, diagnostics, stub.ret);
  if (!lowered) return [];
  if (ts.isArrowFunction(expr.parent) && statesNoGpuType(expr.parent.type))
    noteFirstResultOrigin(stub, untypedOrigin(lowered, expr, scope));
  const retargeted = retargetIntLitCtx(
    retargetIntegerSelection(lowered, expr, stub.ret),
    expr,
    stub.ret,
  );
  const ret = reportIntLitRange(retargeted, expr, stub.ret, sourceFile, diagnostics) ?? retargeted;
  return [withSpan({ s: 'return', expr: ret }, sourceFile, expr)];
}
