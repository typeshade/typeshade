import type {
  EntityName,
  ExportSpecifier,
  Expression,
  Identifier,
  ImportSpecifier,
  TypeNode,
} from 'typescript/ast';
import {
  isConditionalTypeNode,
  isExportDeclaration,
  isExportSpecifier,
  isImportDeclaration,
  isImportSpecifier,
  isQualifiedName,
  isShorthandPropertyAssignment,
  isSourceFile,
  isTypeOnlyImportOrExportDeclaration,
  isTypeQueryNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { isLengthPosition } from '../array-limits/length-name.js';
import type { LinkSymbols } from './link-symbols.js';
import type { Unit } from './types.js';
import type { Units } from './units.js';

export interface ArraySizes {
  sizeValueOf(id: Identifier): { unit: Unit; name: string } | 'refused' | 'local' | undefined;
}

function moduleSpecifierOf(spec: ImportSpecifier | ExportSpecifier): Expression | undefined {
  const declaration = isImportSpecifier(spec) ? spec.parent.parent.parent : spec.parent.parent;
  return isImportDeclaration(declaration) || isExportDeclaration(declaration)
    ? declaration.moduleSpecifier
    : undefined;
}

function wholeName(id: Identifier): EntityName {
  let name: EntityName = id;
  while (isQualifiedName(name.parent)) name = name.parent;
  return name;
}

export function sizeThatNames(id: Identifier): TypeNode | undefined {
  const named = wholeName(id).parent;
  if (isTypeReferenceNode(named)) return isLengthPosition(named) ? named : undefined;
  const projected = named.parent;
  return isTypeQueryNode(named) && isConditionalTypeNode(projected) && isLengthPosition(projected)
    ? projected
    : undefined;
}

export const isArraySize = (id: Identifier): boolean =>
  isTypeReferenceNode(id.parent) && isLengthPosition(id.parent);

function valueInSize(symbols: LinkSymbols, id: Identifier): Symbol | undefined {
  const name = id.parent;
  if (!isQualifiedName(name) || name.left === id) return symbols.valueAt(id);
  const { left } = name as { readonly left: EntityName };
  const written = valueInSize(symbols, isQualifiedName(left) ? (left.right as Identifier) : left);
  const owner = written && symbols.resolveAlias(written);
  return owner && symbols.memberNamed(owner, id.text);
}

export function symbolRead(symbols: LinkSymbols, id: Identifier): Symbol | undefined {
  if (isShorthandPropertyAssignment(id.parent)) return symbols.shorthandValueOf(id.parent);
  return (
    (sizeThatNames(id) === undefined ? undefined : valueInSize(symbols, id)) ?? symbols.symbolAt(id)
  );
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
  const typeNamed = (id: Identifier) => {
    const written = symbols.symbolAt(id);
    const symbol = written && symbols.resolveAlias(written);
    if (symbol === undefined || (symbol.flags & SymbolFlags.Type) === 0) return undefined;
    if (symbols.declarationsOf(symbol).length === 0) return undefined;
    return units.topNameOf(symbol) ?? 'local';
  };
  return {
    sizeValueOf(id) {
      const local = symbols.valueAt(id);
      if (local === undefined || importsTypeOnly(local)) return typeNamed(id);
      const symbol = symbols.resolveAlias(local);
      return symbol === undefined ? 'refused' : (units.topNameOf(symbol) ?? 'local');
    },
  };
}
