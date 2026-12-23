import type { SourceFile, Statement } from 'typescript/ast';
import {
  isArrowFunction,
  isExportDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportDeclaration,
  isNamedExports,
  isNamedImports,
  isTypeOnlyImportDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { withoutHiddenCasts } from '../hidden-casts.js';
import type { LinkedProgram } from '../link/types.js';

function importedAs(name: string, sourceFile: SourceFile): string | undefined {
  for (const s of sourceFile.statements) {
    const clause = isImportDeclaration(s) ? s.importClause : undefined;
    const bindings = clause?.namedBindings;
    if (clause === undefined || isTypeOnlyImportDeclaration(clause)) continue;
    if (bindings === undefined || !isNamedImports(bindings)) continue;
    const found = bindings.elements.find((e) => e.name.text === name && !e.isTypeOnly);
    if (found !== undefined) return (found.propertyName ?? found.name).text;
  }
  return undefined;
}

function givesFunction(s: Statement, name: string): boolean {
  if (isFunctionDeclaration(s)) return s.name?.text === name;
  if (isVariableStatement(s)) {
    return s.declarationList.declarations.some(
      (d) =>
        isIdentifier(d.name) &&
        d.name.text === name &&
        d.initializer !== undefined &&
        (isArrowFunction(d.initializer) || isFunctionExpression(d.initializer)),
    );
  }
  return (
    isExportDeclaration(s) &&
    s.exportClause !== undefined &&
    isNamedExports(s.exportClause) &&
    s.exportClause.elements.some((e) => e.propertyName !== undefined && e.name.text === name)
  );
}

export function withoutHiddenCastsOfFile(
  d: TsCompilerDiagnostic,
  linked: LinkedProgram,
): TsCompilerDiagnostic {
  const file = linked.files.find((f) => f.name === d.fileName)?.sourceFile;
  if (file === undefined) return d;
  return withoutHiddenCasts(d, file, (name) => {
    const exported = importedAs(name, file);
    return (
      exported !== undefined &&
      linked.files.some((f) => f.sourceFile.statements.some((s) => givesFunction(s, exported)))
    );
  });
}
