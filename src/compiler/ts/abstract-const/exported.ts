import { ts } from '../api/index.js';
import { programFileOf } from '../written-context.js';

export function exportedConstant(d: ts.VariableDeclaration): boolean {
  const statement = d.parent.parent;
  if (!ts.isVariableStatement(statement) || !ts.isSourceFile(statement.parent)) return false;
  return (
    statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true ||
    programFileOf(d) !== 0 ||
    (ts.isIdentifier(d.name) && exportedInProgram.get(statement.parent)?.has(d.name.text) === true)
  );
}

const exportedInProgram = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

export function exportedConstantNames(sourceFile: ts.SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  for (const st of sourceFile.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && exportedConstant(d)) out.add(d.name.text);
    }
  }
  return out;
}

export function markExportedConstants(edited: ts.SourceFile, names: ReadonlySet<string>): void {
  if (names.size > 0) exportedInProgram.set(edited, names);
}

export function exportedFunction(f: ts.SignatureDeclaration, sourceFile: ts.SourceFile): boolean {
  if (ts.getCombinedModifierFlags(f as ts.Declaration) & ts.ModifierFlags.Export) return true;
  if (!ts.isFunctionDeclaration(f) || f.name === undefined) return false;
  const name = f.name.text;
  for (const st of sourceFile.statements) {
    if (!ts.isExportDeclaration(st) || st.moduleSpecifier !== undefined) continue;
    const clause = st.exportClause;
    if (clause === undefined || !ts.isNamedExports(clause)) continue;
    for (const spec of clause.elements) {
      if ((spec.propertyName ?? spec.name).getText(sourceFile) === name) return true;
    }
  }
  return false;
}
