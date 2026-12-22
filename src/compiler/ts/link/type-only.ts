import ts from 'typescript';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import type { Unit } from './types.js';

export function typeOnlyImports(checker: ts.TypeChecker): {
  readonly importsTypeOnly: (symbol: ts.Symbol) => boolean;
} {
  const importsTypeOnly = (symbol: ts.Symbol, seen = new Set<ts.Symbol>()): boolean => {
    if ((symbol.flags & ts.SymbolFlags.Alias) === 0 || seen.has(symbol)) return false;
    seen.add(symbol);
    const decl = symbol.declarations?.[0];
    if (decl === undefined) return false;
    if (ts.isTypeOnlyImportOrExportDeclaration(decl)) return true;
    // Why: `import { N } from "./c"` and `export { N } from "./c"` name a module, whose export
    // of `N` may come through an `export *`, which leaves no alias symbol to walk.
    const spec = ts.isImportSpecifier(decl) || ts.isExportSpecifier(decl) ? decl : undefined;
    const from =
      spec === undefined
        ? undefined
        : ts.isImportSpecifier(spec)
          ? spec.parent.parent.parent.moduleSpecifier
          : spec.parent.parent.moduleSpecifier;
    if (spec === undefined || from === undefined) {
      const next = checker.getImmediateAliasedSymbol(symbol);
      return next !== undefined && importsTypeOnly(next, seen);
    }
    const module = checker.getSymbolAtLocation(from);
    const name = (spec.propertyName ?? spec.name).text;
    return module !== undefined && exportedTypeOnly(module, name, seen) === true;
  };
  const exportedTypeOnly = (
    module: ts.Symbol,
    name: string,
    seen: Set<ts.Symbol>,
  ): boolean | undefined => {
    if (seen.has(module)) return true;
    seen.add(module);
    const own = module.exports?.get(ts.escapeLeadingUnderscores(name));
    if (own !== undefined) return importsTypeOnly(own, seen);
    let typeOnly: boolean | undefined;
    const sf = module.declarations?.find(ts.isSourceFile);
    for (const st of sf?.statements ?? []) {
      if (!ts.isExportDeclaration(st) || st.exportClause !== undefined) continue;
      const target = st.moduleSpecifier && checker.getSymbolAtLocation(st.moduleSpecifier);
      if (target === undefined) continue;
      if (!checker.getExportsOfModule(target).some((e) => e.name === name)) continue;
      const via = st.isTypeOnly ? true : exportedTypeOnly(target, name, seen);
      if (via === false) return false;
      if (via === true) typeOnly = true;
    }
    return typeOnly;
  };
  const known = new Map<ts.Symbol, boolean>();
  return {
    importsTypeOnly: (symbol) => {
      let typeOnly = known.get(symbol);
      if (typeOnly === undefined) known.set(symbol, (typeOnly = importsTypeOnly(symbol)));
      return typeOnly;
    },
  };
}

const isAmbient = (node: ts.Node): boolean =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);

export function readsValue(id: ts.Identifier): boolean {
  let read: ts.Node = id;
  while (ts.isPropertyAccessExpression(read.parent) && read.parent.expression === read) {
    read = read.parent;
  }
  const at = read.parent;
  if (ts.isComputedPropertyName(at) && ts.isTypeElement(at.parent)) return false;
  if (ts.findAncestor(at, isAmbient) !== undefined) return false;
  if (ts.isExpressionWithTypeArguments(at) && ts.isHeritageClause(at.parent)) {
    return at.parent.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassLike(at.parent.parent);
  }
  return !(
    ts.isTypeReferenceNode(at) ||
    ts.isQualifiedName(at) ||
    ts.isTypeQueryNode(at) ||
    ts.isExportSpecifier(at) ||
    ts.isExportAssignment(at)
  );
}

export function attributeRefusesAlone(id: ts.Identifier, declared: Unit | undefined): boolean {
  const attribute = ts.findAncestor(id, ts.isDecorator);
  if (attribute === undefined) return false;
  const call = attribute.expression;
  const name = ts.isCallExpression(call) ? call.expression : call;
  const takesOverride =
    ts.isIdentifier(name) && (name.text === 'compute' || name.text === 'workgroup_size');
  return !takesOverride || declared?.fixedName !== 'override';
}

export function typeOnlyRefusal(
  sourceFile: ts.SourceFile,
  id: ts.Identifier,
  binding: ts.Symbol,
): TsCompilerDiagnostic {
  const declared = binding.declarations?.[0];
  const imported =
    declared !== undefined && ts.isTypeOnlyImportDeclaration(declared) ? declared : undefined;
  return makeDiagnostic(
    sourceFile,
    id,
    imported === undefined
      ? `"${id.text}" is a type here, not a value: a "type" import or export on its way to this ` +
          `file drops the value. Write that one without "type".`
      : `"${id.text}" is a type here, not a value: this file imports it with "type". Write ` +
          `${valueImport(imported)}.`,
    TS_CODES.UNKNOWN_NAME,
  );
}

function valueImport(declared: ts.TypeOnlyImportDeclaration): string {
  const clause = ts.findAncestor(declared, ts.isImportDeclaration);
  const from = clause === undefined ? '' : ` from ${clause.moduleSpecifier.getText()}`;
  return ts.isImportSpecifier(declared)
    ? `import { ${declared.propertyName === undefined ? '' : `${declared.propertyName.text} as `}${declared.name.text} }${from}`
    : `import * as ${declared.name!.text}${from}`;
}
