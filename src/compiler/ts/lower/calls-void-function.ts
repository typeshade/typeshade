import type { CallExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { isBarrierIntrinsic } from '../../../core/intrinsics.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { skipParens } from './function/return-checks.js';

export function callsVoidFunction(
  call: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const callee = skipParens(call.expression);
  if (!isIdentifier(callee)) return false;
  const decl = scope.resolveCallee(callee.text);
  if (decl === undefined) return isBarrierIntrinsic(callee.text);
  if (!scope.calleeReady(decl, call, sourceFile, diagnostics)) return false;
  return typeKey(decl.ret) === 'void';
}
