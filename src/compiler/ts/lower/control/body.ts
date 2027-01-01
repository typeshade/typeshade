import type { SourceFile, Statement } from 'typescript/ast';
import { isBlock } from 'typescript/ast/is';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';

export function lowerBody(
  node: Statement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  scope.push();
  try {
    if (isBlock(node))
      return scope.lower.statements(node.statements, sourceFile, scope, diagnostics);
    const one = scope.lower.statement(node, sourceFile, scope, diagnostics);
    if (!one) return [];
    return Array.isArray(one) ? one : [one];
  } finally {
    scope.pop();
  }
}
