import ts from 'typescript';

export function nameAt(
  name: string,
  at: ts.Node,
  space: 'type' | 'value',
): ts.Node | null | undefined {
  const binds = (d: ts.Node): boolean =>
    space === 'type'
      ? ts.isClassDeclaration(d) ||
        ts.isInterfaceDeclaration(d) ||
        ts.isTypeAliasDeclaration(d) ||
        ts.isEnumDeclaration(d) ||
        ts.isModuleDeclaration(d)
      : ts.isClassDeclaration(d) ||
        ts.isFunctionDeclaration(d) ||
        ts.isEnumDeclaration(d) ||
        ts.isModuleDeclaration(d);
  const named = (d: ts.Node): boolean => {
    const n = (d as { readonly name?: ts.Node }).name;
    return n !== undefined && ts.isIdentifier(n) && n.text === name;
  };
  const bindsIn = (b: ts.BindingName): boolean =>
    ts.isIdentifier(b)
      ? b.text === name
      : b.elements.some((e) => !ts.isOmittedExpression(e) && bindsIn(e.name));
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (space === 'type') {
      const params = (n as { readonly typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> })
        .typeParameters;
      const tp = params?.find((p) => p.name.text === name);
      if (tp !== undefined) return tp;
    } else {
      if (ts.isFunctionLike(n)) {
        for (const p of n.parameters) {
          if (bindsIn(p.name)) return p;
        }
      }
      if (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) {
        const list = n.initializer;
        if (list !== undefined && ts.isVariableDeclarationList(list)) {
          const d = list.declarations.find((x) => bindsIn(x.name));
          if (d !== undefined) return d;
        }
      }
      if (ts.isCatchClause(n) && n.variableDeclaration !== undefined) {
        if (bindsIn(n.variableDeclaration.name)) return n.variableDeclaration;
      }
    }
    if (ts.isClassExpression(n) && named(n)) return n;
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isCaseOrDefaultClause(n)) {
      const found: ts.Node[] = [];
      for (const st of n.statements) {
        if (binds(st) && named(st)) found.push(st);
        if (space === 'value' && ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) {
            if (bindsIn(d.name)) found.push(d);
          }
        }
        if (ts.isImportDeclaration(st)) found.push(st);
      }
      const own = found.filter((d) => !ts.isImportDeclaration(d));
      if (own.length > 1) return null;
      if (own.length === 1) return own[0];
      if (found.length > 0) return null;
    }
  }
  return undefined;
}
