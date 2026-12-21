import ts from 'typescript';

export function dottedTypeName(name: ts.EntityName): string | undefined {
  const parts: string[] = [];
  let node: ts.EntityName = name;
  for (;;) {
    if (ts.isIdentifier(node)) {
      parts.unshift(node.text);
      return parts.join('_');
    }
    parts.unshift(node.right.text);
    node = node.left;
  }
}

interface NamespaceStructs {
  readonly flattened: ReadonlySet<string>;
  readonly short: ReadonlyMap<string, string[]>;
  readonly topLevel: ReadonlySet<string>;
  readonly types: ReadonlySet<string>;
}

const NS_STRUCT_CACHE = new WeakMap<ts.SourceFile, NamespaceStructs>();

export function namespaceStructsOf(sourceFile: ts.SourceFile): NamespaceStructs {
  const hit = NS_STRUCT_CACHE.get(sourceFile);
  if (hit) return hit;
  const flattened = new Set<string>();
  const short = new Map<string, string[]>();
  const topLevel = new Set<string>();
  const types = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (ts.isClassDeclaration(stmt) && stmt.name) topLevel.add(stmt.name.text);
    if (ts.isInterfaceDeclaration(stmt)) topLevel.add(stmt.name.text);
    if (ts.isTypeAliasDeclaration(stmt)) topLevel.add(stmt.name.text);
  }
  const walk = (statements: readonly ts.Statement[], prefix: string): void => {
    for (const stmt of statements) {
      if (ts.isModuleDeclaration(stmt) && stmt.body) {
        const inner = prefix === '' ? stmt.name.text : `${prefix}_${stmt.name.text}`;
        if (ts.isModuleBlock(stmt.body)) walk(stmt.body.statements, inner);
        else if (ts.isModuleDeclaration(stmt.body)) walk([stmt.body], inner);
        continue;
      }
      if (prefix !== '' && (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt))) {
        types.add(`${prefix}_${stmt.name.text}`);
      }
      if (prefix === '' || !ts.isClassDeclaration(stmt) || !stmt.name) continue;
      const full = `${prefix}_${stmt.name.text}`;
      flattened.add(full);
      const prior = short.get(stmt.name.text);
      if (prior) prior.push(full);
      else short.set(stmt.name.text, [full]);
    }
  };
  walk(sourceFile.statements, '');
  const value: NamespaceStructs = { flattened, short, topLevel, types };
  NS_STRUCT_CACHE.set(sourceFile, value);
  return value;
}

export function isKeywordTypeSyntax(node: ts.TypeNode): boolean {
  switch (node.kind) {
    case ts.SyntaxKind.AnyKeyword:
    case ts.SyntaxKind.UnknownKeyword:
    case ts.SyntaxKind.StringKeyword:
    case ts.SyntaxKind.VoidKeyword:
    case ts.SyntaxKind.NeverKeyword:
    case ts.SyntaxKind.ObjectKeyword:
    case ts.SyntaxKind.BigIntKeyword:
    case ts.SyntaxKind.SymbolKeyword:
    case ts.SyntaxKind.UndefinedKeyword:
    case ts.SyntaxKind.NullKeyword:
      return true;
    default:
      return false;
  }
}
