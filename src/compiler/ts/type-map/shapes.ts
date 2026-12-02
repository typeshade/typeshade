import ts from 'typescript';

const OPTION_HOLDERS: ReadonlySet<string> = new Set(['builtin', 'location']);

export function isShapeLiteral(node: ts.TypeNode): node is ts.TypeLiteralNode {
  if (!ts.isTypeLiteralNode(node)) return false;
  const parent = node.parent;
  if (parent === undefined) return false;
  if (ts.isTypeAliasDeclaration(parent) && parent.type === node) return false;
  if (ts.isParameter(parent) && ts.isIdentifier(parent.name) && parent.name.text === 'this')
    return false;
  if (
    ts.isTypeReferenceNode(parent) &&
    ts.isIdentifier(parent.typeName) &&
    OPTION_HOLDERS.has(parent.typeName.text)
  )
    return false;
  return !isBrandType(node);
}

export function isBrandType(node: ts.TypeNode): boolean {
  if (!ts.isTypeLiteralNode(node)) return false;
  return node.members.every(
    (m) =>
      ts.isPropertySignature(m) &&
      (ts.isComputedPropertyName(m.name) ||
        (m.type !== undefined &&
          ts.isLiteralTypeNode(m.type) &&
          ts.isStringLiteral(m.type.literal))),
  );
}

function squeezed(node: ts.TypeNode, sourceFile: ts.SourceFile): string {
  if (ts.isTypeLiteralNode(node)) return shapeKey(node.members, sourceFile);
  return node.getText(sourceFile).replace(/\s+/g, '');
}

export function shapeKey(members: readonly ts.TypeElement[], sourceFile: ts.SourceFile): string {
  const parts: string[] = [];
  for (const member of members) {
    if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name) || !member.type) {
      parts.push(`?${member.getText(sourceFile).replace(/\s+/g, '')}`);
      continue;
    }
    const optional = member.questionToken === undefined ? '' : '?';
    parts.push(`${member.name.text}${optional}:${squeezed(member.type, sourceFile)}`);
  }
  return `{${parts.sort().join(';')}}`;
}

function hashOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function shapeName(key: string): string {
  return `Shape_${hashOf(key)}`;
}

const SHOWN = new Map<string, string>();

export function shownShape(name: string): string | undefined {
  return SHOWN.get(name);
}

function writtenShape(literal: ts.TypeLiteralNode, sourceFile: ts.SourceFile): string {
  const parts = literal.members.map((m) =>
    m
      .getText(sourceFile)
      .replace(/[,;]\s*$/, '')
      .replace(/\s+/g, ' '),
  );
  return `{ ${parts.join('; ')} }`;
}

export function shapeNameOf(literal: ts.TypeLiteralNode, sourceFile: ts.SourceFile): string {
  const key = shapeKey(literal.members, sourceFile);
  for (const stmt of sourceFile.statements) {
    const named = namedMembers(stmt);
    if (named !== undefined && shapeKey(named.members, sourceFile) === key) return named.name;
  }
  const name = shapeName(key);
  if (!SHOWN.has(name)) SHOWN.set(name, writtenShape(literal, sourceFile));
  return name;
}

function namedMembers(
  stmt: ts.Statement,
): { readonly name: string; readonly members: readonly ts.TypeElement[] } | undefined {
  if (
    ts.isInterfaceDeclaration(stmt) &&
    stmt.typeParameters === undefined &&
    stmt.heritageClauses === undefined
  )
    return { name: stmt.name.text, members: stmt.members };
  if (
    ts.isTypeAliasDeclaration(stmt) &&
    stmt.typeParameters === undefined &&
    ts.isTypeLiteralNode(stmt.type)
  )
    return { name: stmt.name.text, members: stmt.type.members };
  return undefined;
}

export type ShapeUse = {
  readonly name: string;
  readonly members: readonly ts.TypeElement[];
};

export function shapeUsesOf(sourceFile: ts.SourceFile): readonly ShapeUse[] {
  const named = new Map<string, readonly ts.TypeElement[]>();
  for (const stmt of sourceFile.statements) {
    const n = namedMembers(stmt);
    if (n !== undefined && !named.has(n.name)) named.set(n.name, n.members);
  }
  const out = new Map<string, ShapeUse>();
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) && isShapeLiteral(node)) {
      const name = shapeNameOf(node, sourceFile);
      if (!out.has(name)) out.set(name, { name, members: named.get(name) ?? node.members });
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return [...out.values()];
}
