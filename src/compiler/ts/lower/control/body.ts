import { ts } from '../../api/index.js';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';

export function lowerBody(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  if (ts.isBlock(node))
    return scope.lower.statements(node.statements, sourceFile, scope, diagnostics);
  const one = scope.lower.statement(node, sourceFile, scope, diagnostics);
  if (!one) return [];
  return Array.isArray(one) ? one : [one];
}
