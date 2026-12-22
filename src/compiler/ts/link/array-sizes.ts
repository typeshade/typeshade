import type {
  ExportSpecifier,
  Expression,
  Identifier,
  ImportSpecifier,
  Node,
} from 'typescript/ast';
import {
  isExportDeclaration,
  isExportSpecifier,
  isImportDeclaration,
  isIdentifier,
  isImportSpecifier,
  isInterfaceDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeOnlyImportOrExportDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import type { LinkSymbols } from './link-symbols.js';
import { topStatementOf } from './statements.js';
import type { ProgramFile, Unit } from './types.js';
import type { Units } from './units.js';

export interface ArraySizes {
  isArraySize(id: Identifier): boolean;
  sizeValueOf(
    file: ProgramFile,
    id: Identifier,
  ): { unit: Unit; name: string } | 'refused' | undefined;
}

function moduleSpecifierOf(spec: ImportSpecifier | ExportSpecifier): Expression | undefined {
  const declaration = isImportSpecifier(spec) ? spec.parent.parent.parent : spec.parent.parent;
  return isImportDeclaration(declaration) || isExportDeclaration(declaration)
    ? declaration.moduleSpecifier
    : undefined;
}

export function createArraySizes(symbols: LinkSymbols, units: Units): ArraySizes {
  const exportedTypeOnly = (
    module: Symbol,
    name: string,
    seen: Set<Symbol>,
  ): boolean | undefined => {
    if (seen.has(module)) return true;
    seen.add(module);
    const own = symbols.exportNamed(module, name);
    if (own !== undefined) return importsTypeOnly(own, seen);
    let typeOnly: boolean | undefined;
    const sf = symbols.declarationsOf(module).find(isSourceFile);
    for (const st of sf?.statements ?? []) {
      if (!isExportDeclaration(st) || st.exportClause !== undefined) continue;
      const target = st.moduleSpecifier && symbols.symbolAt(st.moduleSpecifier);
      if (target === undefined) continue;
      if (!symbols.exportsOf(target).some((e) => e.name === name)) continue;
      const via = st.isTypeOnly ? true : exportedTypeOnly(target, name, seen);
      if (via === false) return false;
      if (via === true) typeOnly = true;
    }
    return typeOnly;
  };
  const importsTypeOnly = (symbol: Symbol, seen = new Set<Symbol>()): boolean => {
    if ((symbol.flags & SymbolFlags.Alias) === 0 || seen.has(symbol)) return false;
    seen.add(symbol);
    const decl = symbols.declarationsOf(symbol)[0];
    if (decl === undefined) return false;
    if (isTypeOnlyImportOrExportDeclaration(decl)) return true;
    // Why: `import { N } from "./c"` and `export { N } from "./c"` name a module, whose export
    // of `N` may come through an `export *`, which leaves no alias symbol to walk.
    const spec = isImportSpecifier(decl) || isExportSpecifier(decl) ? decl : undefined;
    const from = spec === undefined ? undefined : moduleSpecifierOf(spec);
    if (spec === undefined || from === undefined) {
      const next = symbols.immediateAliasOf(symbol);
      return next !== undefined && importsTypeOnly(next, seen);
    }
    const module = symbols.symbolAt(from);
    const name = (spec.propertyName ?? spec.name).text;
    return module !== undefined && exportedTypeOnly(module, name, seen) === true;
  };
  return {
    isArraySize(id) {
      const size = id.parent;
      const arrayType = size.parent;
      return (
        isTypeReferenceNode(arrayType) &&
        isIdentifier(arrayType.typeName) &&
        arrayType.typeName.text === 'array' &&
        arrayType.typeArguments?.[1] === size
      );
    },
    sizeValueOf(file, id) {
      const local = symbols.valuesInScope(file).get(id.text);
      if (local === undefined || importsTypeOnly(local)) return undefined;
      const symbol = symbols.resolveAlias(local);
      if (symbol === undefined) return 'refused';
      for (const d of symbols.declarationsOf(symbol)) {
        if (isInterfaceDeclaration(d) || isTypeAliasDeclaration(d)) continue;
        const stmt = topStatementOf(d);
        const unit = stmt === undefined ? undefined : units.unitOfStatement.get(stmt);
        const name = (d as { name?: Node }).name;
        if (unit !== undefined && name !== undefined && isIdentifier(name)) {
          return { unit, name: name.text };
        }
      }
      return undefined;
    },
  };
}
