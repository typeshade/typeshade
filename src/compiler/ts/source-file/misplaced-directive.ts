import { ts } from '../api/index.js';
import { TS_CODES } from '../codes.js';
import { USE_TYPESHADE } from '../directive.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';

export function reportMisplacedDirective(
  sourceFile: ts.SourceFile,
  directive: ts.ExpressionStatement,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const first = sourceFile.statements[0];
  if (first === undefined || first === directive) return;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      directive,
      `"${USE_TYPESHADE}" must be the file's first statement: here it follows ${describeStatement(first)}, ` +
        `so TypeScript reads it as an ordinary string and not as a directive. Move it to the top of the file.`,
      TS_CODES.MISPLACED_DIRECTIVE,
    ),
  );
}

function describeStatement(stmt: ts.Statement): string {
  if (ts.isClassDeclaration(stmt)) return 'a class declaration';
  if (ts.isFunctionDeclaration(stmt)) return 'a function declaration';
  if (ts.isInterfaceDeclaration(stmt)) return 'an interface declaration';
  if (ts.isTypeAliasDeclaration(stmt)) return 'a type alias';
  if (ts.isVariableStatement(stmt)) return 'a variable declaration';
  if (ts.isImportDeclaration(stmt)) return 'an import';
  if (ts.isExpressionStatement(stmt) && ts.isStringLiteral(stmt.expression))
    return `the "${stmt.expression.text}" directive`;
  return 'another statement';
}
