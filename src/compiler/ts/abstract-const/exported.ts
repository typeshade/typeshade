import { ModifierFlags, SyntaxKind } from 'typescript/ast';
import type {
  Declaration,
  SignatureDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isNamedExports,
  isSourceFile,
  isVariableStatement,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import { programFileOf } from '../written-context.js';

export function exportedConstant(d: VariableDeclaration): boolean {
  const statement = d.parent.parent;
  if (!isVariableStatement(statement) || !isSourceFile(statement.parent)) return false;
  return (
    statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword) === true ||
    programFileOf(d) !== 0 ||
    (isIdentifier(d.name) && exportedInProgram.get(statement.parent)?.has(d.name.text) === true)
  );
}

const exportedInProgram = new WeakMap<SourceFile, ReadonlySet<string>>();

export function exportedConstantNames(sourceFile: SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  for (const st of sourceFile.statements) {
    if (!isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (isIdentifier(d.name) && exportedConstant(d)) out.add(d.name.text);
    }
  }
  return out;
}

export function markExportedConstants(edited: SourceFile, names: ReadonlySet<string>): void {
  if (names.size > 0) exportedInProgram.set(edited, names);
  else exportedInProgram.delete(edited);
}

export function exportedFunction(f: SignatureDeclaration, sourceFile: SourceFile): boolean {
  if (getCombinedModifierFlags(f as Declaration) & ModifierFlags.Export) return true;
  if (!isFunctionDeclaration(f) || f.name === undefined) return false;
  const name = f.name.text;
  for (const st of sourceFile.statements) {
    if (!isExportDeclaration(st) || st.moduleSpecifier !== undefined) continue;
    const clause = st.exportClause;
    if (clause === undefined || !isNamedExports(clause)) continue;
    for (const spec of clause.elements) {
      if ((spec.propertyName ?? spec.name).getText(sourceFile) === name) return true;
    }
  }
  return false;
}
