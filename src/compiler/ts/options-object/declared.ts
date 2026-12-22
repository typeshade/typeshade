import type {
  ClassDeclaration,
  EnumDeclaration,
  InterfaceDeclaration,
  SourceFile,
  TypeAliasDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';

export type OptionsDeclaration =
  TypeAliasDeclaration | InterfaceDeclaration | ClassDeclaration | EnumDeclaration;

const tables = fileRunTable<ReadonlyMap<string, OptionsDeclaration>>();

function tableOf(sourceFile: SourceFile): ReadonlyMap<string, OptionsDeclaration> {
  const known = tables.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Map<string, OptionsDeclaration>();
  for (const stmt of sourceFile.statements) {
    const declaration =
      isTypeAliasDeclaration(stmt) ||
      isInterfaceDeclaration(stmt) ||
      isClassDeclaration(stmt) ||
      isEnumDeclaration(stmt)
        ? stmt
        : undefined;
    if (declaration?.name !== undefined && !out.has(declaration.name.text))
      out.set(declaration.name.text, declaration);
  }
  tables.set(sourceFile, out);
  return out;
}

export function declarationOf(
  sourceFile: SourceFile,
  name: string,
): OptionsDeclaration | undefined {
  return tableOf(sourceFile).get(name);
}
