import type { ArrayLiteralExpression, SourceFile, VariableDeclaration } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { LoweringScope } from '../context.js';
import { refuseListSpread } from '../lower/expression-array.js';
import { lowerUntypedList } from '../lower/expression-array/untyped-list.js';

export function lowerModuleLetList(
  decl: VariableDeclaration,
  list: ArrayLiteralExpression,
  name: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (refuseListSpread(list, sourceFile, scope, diagnostics)) return undefined;
  const declared = { said: `Module let "${name}"`, head: `let ${name}`, at: decl };
  return lowerUntypedList(list, declared, { sourceFile, scope, diagnostics });
}
