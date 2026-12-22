import ts from 'typescript';

type MembersOf = ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeLiteralNode;

const isStatic = (m: ts.ClassElement | ts.TypeElement): boolean =>
  ts.canHaveModifiers(m) &&
  (ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword) ?? false);

function declarationsNamed(name: string, sourceFile: ts.SourceFile): MembersOf[] {
  return sourceFile.statements.flatMap((st): MembersOf[] => {
    if (ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st)) {
      return st.name?.text === name ? [st] : [];
    }
    return ts.isTypeAliasDeclaration(st) && st.name.text === name && ts.isTypeLiteralNode(st.type)
      ? [st.type]
      : [];
  });
}

function ownMembers(declaration: MembersOf, required: boolean): string[] | undefined {
  const out: string[] = [];
  for (const m of declaration.members) {
    if (ts.isConstructorDeclaration(m)) {
      for (const p of m.parameters) {
        if (required && p.questionToken !== undefined) continue;
        if (ts.isParameterPropertyDeclaration(p, m) && ts.isIdentifier(p.name)) {
          out.push(p.name.text);
        }
      }
      continue;
    }
    if (isStatic(m) || m.name === undefined) continue;
    if (!ts.isIdentifier(m.name)) return undefined;
    if (required && 'questionToken' in m && m.questionToken !== undefined) continue;
    out.push(m.name.text);
  }
  return out;
}

export function declaredMembers(
  of: string | ts.TypeLiteralNode,
  required: boolean,
  sourceFile: ts.SourceFile,
  above: ReadonlySet<string> = new Set(),
): ReadonlySet<string> | undefined {
  const declarations = typeof of === 'string' ? declarationsNamed(of, sourceFile) : [of];
  if (declarations.length === 0 || (typeof of === 'string' && above.has(of))) return undefined;
  const out = new Set<string>();
  for (const declaration of declarations) {
    const own = ownMembers(declaration, required);
    if (own === undefined) return undefined;
    for (const name of own) out.add(name);
    if (ts.isTypeLiteralNode(declaration)) continue;
    for (const clause of declaration.heritageClauses ?? []) {
      if (clause.token === ts.SyntaxKind.ImplementsKeyword) continue;
      for (const { expression, typeArguments } of clause.types) {
        if (!ts.isIdentifier(expression) || typeArguments !== undefined) return undefined;
        const seen = new Set([...above, ...(typeof of === 'string' ? [of] : [])]);
        const base = declaredMembers(expression.text, required, sourceFile, seen);
        if (base === undefined) return undefined;
        for (const name of base) out.add(name);
      }
    }
  }
  return out;
}
