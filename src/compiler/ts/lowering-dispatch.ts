import type { ts } from './api/index.js';
import type { Expr, Stmt } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { LoweringScope } from './context.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export interface LoweringDispatch {
  expression(
    node: ts.Expression,
    sourceFile: ts.SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
    contextual?: ShaderType,
  ): Expr | undefined;
  lvalue(
    expression: ts.Expression,
    sourceFile: ts.SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
    into?: boolean,
    multiSwizzle?: boolean,
  ): Expr | undefined;
  statement(
    node: ts.Statement,
    sourceFile: ts.SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
  ): Stmt | Stmt[] | undefined;
  statements(
    statements: readonly ts.Statement[],
    sourceFile: ts.SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
  ): Stmt[];
  declarationList(
    list: ts.VariableDeclarationList,
    statement: ts.Node,
    sourceFile: ts.SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
    declarations?: readonly ts.VariableDeclaration[],
  ): Stmt | Stmt[] | undefined;
  expressionAsStatement(
    expr: ts.Expression,
    node: ts.Node,
    sourceFile: ts.SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
  ): Stmt | Stmt[] | undefined;
}
