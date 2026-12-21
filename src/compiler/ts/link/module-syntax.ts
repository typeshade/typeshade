import { ScriptKind } from 'typescript/ast';
import type { SourceFile } from 'typescript/ast';
import {
  isExportDeclaration,
  isExternalModuleReference,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isStringLiteral,
} from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { findUseTypeshadeDirective, isUseTypeshadeDirective } from '../directive.js';

export function hasModuleReference(sourceFile: SourceFile): boolean {
  return sourceFile.statements.some(
    (s) =>
      isImportDeclaration(s) ||
      (isExportDeclaration(s) && s.moduleSpecifier !== undefined) ||
      (isImportEqualsDeclaration(s) && isExternalModuleReference(s.moduleReference)),
  );
}

export function beginsWithDirective(fileName: string, text: string): boolean {
  const probe = parseSourceFile(fileName, text, ScriptKind.TS);
  return findUseTypeshadeDirective(probe) !== undefined;
}

export function pureAliasSpecifier(sf: SourceFile): string | undefined {
  const [directive, star] = sf.statements;
  return sf.statements.length === 2 &&
    directive !== undefined &&
    isUseTypeshadeDirective(directive) &&
    star !== undefined &&
    isExportDeclaration(star) &&
    !star.isTypeOnly &&
    star.exportClause === undefined &&
    star.attributes === undefined &&
    star.assertClause === undefined &&
    star.moduleSpecifier !== undefined &&
    isStringLiteral(star.moduleSpecifier)
    ? star.moduleSpecifier.text
    : undefined;
}
