import type { Node, SourceFile } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { usedAsValue } from './refusals.js';

export const hostCallExpr = (stub: FuncDecl, args: readonly Expr[]): Expr => ({
  op: 'call',
  type: stub.ret,
  fn: stub.name,
  args: [...args],
  declRef: stub,
  host: true,
});

export function hostCalleeReady(
  stub: FuncDecl,
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (isCallExpression(at)) return true;
  pushDiag(diagnostics, sourceFile, at, usedAsValue(stub.name), TS_CODES.UNSUPPORTED);
  return false;
}
