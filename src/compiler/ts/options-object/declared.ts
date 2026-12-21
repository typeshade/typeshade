import { ts } from '../api/index.js';

export type OptionsDeclaration =
  ts.TypeAliasDeclaration | ts.InterfaceDeclaration | ts.ClassDeclaration | ts.EnumDeclaration;

const tables = new WeakMap<ts.SourceFile, ReadonlyMap<string, OptionsDeclaration>>();

function tableOf(sourceFile: ts.SourceFile): ReadonlyMap<string, OptionsDeclaration> {
  const known = tables.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Map<string, OptionsDeclaration>();
  for (const stmt of sourceFile.statements) {
    const declaration =
      ts.isTypeAliasDeclaration(stmt) ||
      ts.isInterfaceDeclaration(stmt) ||
      ts.isClassDeclaration(stmt) ||
      ts.isEnumDeclaration(stmt)
        ? stmt
        : undefined;
    if (declaration?.name !== undefined && !out.has(declaration.name.text))
      out.set(declaration.name.text, declaration);
  }
  tables.set(sourceFile, out);
  return out;
}

export function declarationOf(
  sourceFile: ts.SourceFile,
  name: string,
): OptionsDeclaration | undefined {
  return tableOf(sourceFile).get(name);
}
