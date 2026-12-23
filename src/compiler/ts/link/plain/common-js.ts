import { SyntaxKind } from 'typescript/ast';
import type { SourceFile, Statement } from 'typescript/ast';
import { isExportAssignment, isExportDeclaration, isImportDeclaration } from 'typescript/ast/is';
import { hasModifier } from '../statements.js';
import { namesUsedAsValues } from './value-uses.js';

const NAMES: ReadonlySet<string> = new Set(['module', 'exports', 'require']);

const isModuleSyntax = (statement: Statement): boolean =>
  isImportDeclaration(statement) ||
  isExportDeclaration(statement) ||
  isExportAssignment(statement) ||
  hasModifier(statement, SyntaxKind.ExportKeyword);

export function isCommonJs(sf: SourceFile): boolean {
  if (sf.statements.some((s) => isExportAssignment(s) && s.isExportEquals)) return true;
  if (sf.statements.some(isModuleSyntax)) return false;
  return [...namesUsedAsValues(sf)].some((name) => NAMES.has(name));
}
