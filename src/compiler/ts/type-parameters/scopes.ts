import ts from 'typescript';

export type Space = 'type' | 'value';

interface Declared {
  readonly node: ts.Node;
  readonly scope: ts.Node;
  readonly spaces: readonly Space[];
}

export type Scopes = ReadonlyMap<string, readonly Declared[]>;

const isBlockScope = (n: ts.Node): boolean =>
  ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isCaseBlock(n);

const isFunctionScope = (n: ts.Node): boolean =>
  ts.isFunctionLike(n) ||
  ts.isSourceFile(n) ||
  ts.isModuleBlock(n) ||
  ts.isClassStaticBlockDeclaration(n);

const above = (n: ts.Node, holds: (n: ts.Node) => boolean): ts.Node =>
  ts.findAncestor(n.parent, holds) ?? n.getSourceFile();

const bodyOf = (scope: ts.Node): ts.Node => {
  const { body } = scope as { readonly body?: ts.Node };
  return body !== undefined && ts.isFunctionLike(scope) ? body : scope;
};

function scopeOfVariable(d: ts.VariableDeclaration): ts.Node {
  if (ts.isCatchClause(d.parent)) return d.parent;
  if ((ts.getCombinedNodeFlags(d) & ts.NodeFlags.BlockScoped) === 0)
    return bodyOf(above(d, isFunctionScope));
  const holder = d.parent.parent;
  return ts.isVariableStatement(holder) ? above(holder, isBlockScope) : holder;
}

function scopeOfBinding(name: ts.Node): ts.Node {
  const holder = ts.findAncestor(name, (n) => ts.isParameter(n) || ts.isVariableDeclaration(n))!;
  return ts.isVariableDeclaration(holder) ? scopeOfVariable(holder) : holder.parent;
}

function declaredBy(n: ts.Node): (Declared & { readonly name: ts.Node }) | undefined {
  if (ts.isTypeParameterDeclaration(n))
    return { node: n, name: n.name, scope: n.parent, spaces: ['type'] };
  if (ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n))
    return { node: n, name: n.name, scope: scopeOfBinding(n), spaces: ['value'] };
  if (ts.isFunctionExpression(n) || ts.isClassExpression(n))
    return n.name && { node: n, name: n.name, scope: n, spaces: ['type', 'value'] };
  if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n))
    return { node: n, name: n.name, scope: above(n, isBlockScope), spaces: ['type'] };
  if (ts.isFunctionDeclaration(n))
    return n.name && { node: n, name: n.name, scope: above(n, isBlockScope), spaces: ['value'] };
  const both =
    ts.isClassDeclaration(n) ||
    ts.isEnumDeclaration(n) ||
    ts.isModuleDeclaration(n) ||
    ts.isImportClause(n) ||
    ts.isImportSpecifier(n) ||
    ts.isNamespaceImport(n) ||
    ts.isImportEqualsDeclaration(n);
  return both && n.name
    ? { node: n, name: n.name, scope: above(n, isBlockScope), spaces: ['type', 'value'] }
    : undefined;
}

export function scopesOf(sourceFile: ts.SourceFile): Scopes {
  const out = new Map<string, Declared[]>();
  const visit = (n: ts.Node): void => {
    const declared = declaredBy(n);
    if (declared !== undefined && ts.isIdentifier(declared.name)) {
      const of = out.get(declared.name.text) ?? [];
      out.set(declared.name.text, of);
      of.push(declared);
    }
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  return out;
}

export function declarationAt(
  scopes: Scopes,
  name: string,
  at: ts.Node,
  space: Space,
): ts.Node | 'unclear' | undefined {
  const declared = (scopes.get(name) ?? []).filter((d) => d.spaces.includes(space));
  if (declared.length === 0) return undefined;
  let isOutside = false;
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isDecorator(n) || ts.isComputedPropertyName(n)) isOutside = true;
    if (isOutside) {
      if (ts.isFunctionLike(n) || ts.isClassElement(n)) isOutside = false;
      continue;
    }
    const isBody = space === 'value' && ts.isBlock(n) && ts.isFunctionLike(n.parent);
    const here = declared.filter((d) => d.scope === n || (isBody && d.scope === n!.parent));
    if (here.length === 1) return here[0]!.node;
    if (here.length > 1 || ts.isModuleBlock(n)) return 'unclear';
  }
  return undefined;
}
