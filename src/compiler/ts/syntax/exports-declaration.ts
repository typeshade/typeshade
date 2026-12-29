import { SyntaxKind } from 'typescript/ast';
import type { CanHaveModifiers, SourceFile, Statement } from 'typescript/ast';
import { isExportDeclaration, isNamedExports } from 'typescript/ast/is';

export function exportsDeclaration(sourceFile: SourceFile, stmt: Statement, name: string): boolean {
  if (
    ((stmt as CanHaveModifiers).getModifiers() ?? []).some(
      (m) => m.kind === SyntaxKind.ExportKeyword,
    )
  )
    return true;
  return sourceFile.statements.some(
    (st) =>
      isExportDeclaration(st) &&
      st.moduleSpecifier === undefined &&
      st.exportClause !== undefined &&
      isNamedExports(st.exportClause) &&
      st.exportClause.elements.some((el) => (el.propertyName ?? el.name).text === name),
  );
}
