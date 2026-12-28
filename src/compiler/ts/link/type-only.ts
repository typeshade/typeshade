import { SyntaxKind } from 'typescript/ast';
import type {
  ExportSpecifier,
  Expression,
  Identifier,
  ImportSpecifier,
  Node,
  TypeOnlyImportDeclaration,
} from 'typescript/ast';
import {
  canHaveModifiers,
  findAncestor,
  isCallExpression,
  isClassLikeDeclaration,
  isComputedPropertyName,
  isDecorator,
  isExportAssignment,
  isExportDeclaration,
  isExportSpecifier,
  isExpressionWithTypeArguments,
  isHeritageClause,
  isIdentifier,
  isImportDeclaration,
  isImportSpecifier,
  isPropertyAccessExpression,
  isQualifiedName,
  isSourceFile,
  isTypeElement,
  isTypeOnlyImportDeclaration,
  isTypeOnlyImportOrExportDeclaration,
  isTypeQueryNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkSymbols } from './link-symbols.js';
import { fixedNameOf } from './statements.js';
import type { ProgramFile, Unit } from './types.js';

function moduleSpecifierOf(spec: ImportSpecifier | ExportSpecifier): Expression | undefined {
  const declaration = isImportSpecifier(spec) ? spec.parent.parent.parent : spec.parent.parent;
  return isImportDeclaration(declaration) || isExportDeclaration(declaration)
    ? declaration.moduleSpecifier
    : undefined;
}

export function typeOnlyImports(symbols: LinkSymbols): (symbol: Symbol) => boolean {
  const exportedTypeOnly = (
    module: Symbol,
    name: string,
    seen: Set<Symbol | string>,
  ): boolean | undefined => {
    const at = `${module.name}\u0000${name}`;
    if (seen.has(at)) return true;
    seen.add(at);
    const own = symbols.exportNamed(module, name);
    if (own !== undefined) return importsTypeOnly(own, seen);
    const first = symbols.exportsOf(module).find((e) => e.name === name);
    if (first !== undefined && importsTypeOnly(first, new Set(seen))) return true;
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
  const importsTypeOnly = (symbol: Symbol, seen = new Set<Symbol | string>()): boolean => {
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
  const known = new Map<Symbol, boolean>();
  return (symbol) => {
    let typeOnly = known.get(symbol);
    if (typeOnly === undefined) known.set(symbol, (typeOnly = importsTypeOnly(symbol)));
    return typeOnly;
  };
}

const isAmbient = (node: Node): boolean =>
  canHaveModifiers(node) &&
  (node.getModifiers() ?? []).some((m) => m.kind === SyntaxKind.DeclareKeyword);

export function readsValue(id: Identifier): boolean {
  let read: Node = id;
  while (isPropertyAccessExpression(read.parent) && read.parent.expression === read) {
    read = read.parent;
  }
  const at = read.parent;
  if (isComputedPropertyName(at) && isTypeElement(at.parent)) return false;
  if (findAncestor(at, isAmbient) !== undefined) return false;
  if (isExpressionWithTypeArguments(at) && isHeritageClause(at.parent)) {
    return (
      at.parent.token === SyntaxKind.ExtendsKeyword && isClassLikeDeclaration(at.parent.parent)
    );
  }
  return !(
    isTypeReferenceNode(at) ||
    isQualifiedName(at) ||
    isTypeQueryNode(at) ||
    isExportSpecifier(at) ||
    isExportAssignment(at)
  );
}

export function attributeRefusesAlone(
  id: Identifier,
  declared: { unit: Unit; name: string } | undefined,
): boolean {
  const attribute = findAncestor(id, isDecorator);
  if (attribute === undefined) return false;
  const call = attribute.expression;
  const name = isCallExpression(call) ? call.expression : call;
  const takesOverride =
    isIdentifier(name) && (name.text === 'compute' || name.text === 'workgroup_size');
  if (!takesOverride || declared === undefined) return true;
  const { unit, name: written } = declared;
  return !unit.names.some((n) => n.text === written && fixedNameOf(unit.stmt, n) === 'override');
}

export function typeOnlyRefusal(
  file: ProgramFile,
  id: Identifier,
  declared: Node | undefined,
): TsCompilerDiagnostic {
  const imported =
    declared !== undefined && isTypeOnlyImportDeclaration(declared) ? declared : undefined;
  return diagnosticInFile(
    file,
    id,
    imported === undefined
      ? `"${id.text}" is a type here, not a value: a "type" import or export on its way to this ` +
          `file drops the value. Write that one without "type".`
      : `"${id.text}" is a type here, not a value: this file imports it with "type". Write ` +
          `${valueImport(imported)}.`,
    TS_CODES.UNKNOWN_NAME,
  );
}

function valueImport(declared: TypeOnlyImportDeclaration): string {
  const clause = findAncestor(declared, isImportDeclaration);
  const from = clause === undefined ? '' : ` from ${clause.moduleSpecifier.getText()}`;
  return isImportSpecifier(declared)
    ? `import { ${declared.propertyName === undefined ? '' : `${declared.propertyName.text} as `}${declared.name.text} }${from}`
    : `import * as ${declared.name!.text}${from}`;
}
