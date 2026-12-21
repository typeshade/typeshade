import type {
  Expression,
  Node,
  SourceFile,
  Statement,
  VariableDeclaration,
  VariableDeclarationList,
} from 'typescript/ast';
import type { Expr, Stmt } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { LoweringScope } from './context.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export interface LoweringDispatch {
  expression(
    node: Expression,
    sourceFile: SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
    contextual?: ShaderType,
  ): Expr | undefined;
  lvalue(
    expression: Expression,
    sourceFile: SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
    into?: boolean,
    multiSwizzle?: boolean,
  ): Expr | undefined;
  statement(
    node: Statement,
    sourceFile: SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
  ): Stmt | Stmt[] | undefined;
  statements(
    statements: readonly Statement[],
    sourceFile: SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
  ): Stmt[];
  declarationList(
    list: VariableDeclarationList,
    statement: Node,
    sourceFile: SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
    declarations?: readonly VariableDeclaration[],
  ): Stmt | Stmt[] | undefined;
  expressionAsStatement(
    expr: Expression,
    node: Node,
    sourceFile: SourceFile,
    scope: LoweringScope,
    diagnostics: TsCompilerDiagnostic[],
  ): Stmt | Stmt[] | undefined;
}
