import { ScriptKind } from 'typescript/ast';
import type { SourceFile, Statement } from 'typescript/ast';
import {
  isExportDeclaration,
  isExternalModuleReference,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isStringLiteral,
} from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { directiveStatementOf, isDirectiveStatement } from '../directive-statement.js';

export const isModuleAlias = (stmt: Statement): boolean =>
  isImportEqualsDeclaration(stmt) && isExternalModuleReference(stmt.moduleReference);

export function hasModuleReference(sourceFile: SourceFile): boolean {
  return sourceFile.statements.some(
    (s) =>
      isImportDeclaration(s) ||
      (isExportDeclaration(s) && s.moduleSpecifier !== undefined) ||
      isModuleAlias(s),
  );
}

export function beginsWithDirective(fileName: string, text: string): boolean {
  const probe = parseSourceFile(fileName, text, ScriptKind.TS);
  return directiveStatementOf(probe) !== undefined;
}

export function pureAliasSpecifier(sf: SourceFile): string | undefined {
  const [directive, star] = sf.statements;
  return sf.statements.length === 2 &&
    directive !== undefined &&
    isDirectiveStatement(directive) &&
    star !== undefined &&
    isExportDeclaration(star) &&
    !star.isTypeOnly &&
    star.exportClause === undefined &&
    star.attributes === undefined &&
    star.moduleSpecifier !== undefined &&
    isStringLiteral(star.moduleSpecifier)
    ? star.moduleSpecifier.text
    : undefined;
}
