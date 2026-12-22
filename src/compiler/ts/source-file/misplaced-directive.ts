import type { ExpressionStatement, SourceFile, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isExpressionStatement,
  isFunctionDeclaration,
  isImportDeclaration,
  isInterfaceDeclaration,
  isStringLiteral,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { USE_TYPESHADE } from '../directive-statement.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';

export function reportMisplacedDirective(
  sourceFile: SourceFile,
  directive: ExpressionStatement,
  diagnostics: TsCompilerDiagnostic[],
  fileName: string = sourceFile.fileName,
): void {
  const first = sourceFile.statements[0];
  if (first === undefined || first === directive) return;
  diagnostics.push({
    ...makeDiagnostic(
      sourceFile,
      directive,
      `"${USE_TYPESHADE}" must be the file's first statement: here it follows ${describeStatement(first)}, ` +
        `so TypeScript reads it as an ordinary string and not as a directive. Move it to the top of the file.`,
      TS_CODES.MISPLACED_DIRECTIVE,
    ),
    fileName,
  });
}

function describeStatement(stmt: Statement): string {
  if (isClassDeclaration(stmt)) return 'a class declaration';
  if (isFunctionDeclaration(stmt)) return 'a function declaration';
  if (isInterfaceDeclaration(stmt)) return 'an interface declaration';
  if (isTypeAliasDeclaration(stmt)) return 'a type alias';
  if (isVariableStatement(stmt)) return 'a variable declaration';
  if (isImportDeclaration(stmt)) return 'an import';
  if (isExpressionStatement(stmt) && isStringLiteral(stmt.expression))
    return `the "${stmt.expression.text}" directive`;
  return 'another statement';
}
