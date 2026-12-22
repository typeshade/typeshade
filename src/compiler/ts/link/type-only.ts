import ts from 'typescript';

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
  return { importsTypeOnly: (symbol) => importsTypeOnly(symbol) };
}
