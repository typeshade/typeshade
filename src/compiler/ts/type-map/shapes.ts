import { ts } from '../api/index.js';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';
import { UTILITY_TYPES } from '../options-object/utility-types.js';
import { isOnlyAtOptions } from '../options-object/only-at-options.js';
import { namedByContext } from './shape-context.js';
import { resolvedFieldType } from './shape-field-type.js';

const OPTION_HOLDERS: ReadonlySet<string> = new Set(['builtin', 'location']);

function standsOnlyForOptions(node: ts.TypeNode): boolean {
  let at: ts.Node = node;
  while (
    at.parent !== undefined &&
    (ts.isIntersectionTypeNode(at.parent) ||
      ts.isUnionTypeNode(at.parent) ||
      ts.isParenthesizedTypeNode(at.parent))
  )
    at = at.parent;
  const declaration = at.parent;
  return (
    declaration !== undefined &&
    ts.isTypeAliasDeclaration(declaration) &&
    declaration.type === at &&
    isOnlyAtOptions(node.getSourceFile(), declaration.name.text)
  );
}

function standsInOptions(node: ts.TypeNode): boolean {
  let at: ts.Node = node;
  while (
    at.parent !== undefined &&
    (ts.isIntersectionTypeNode(at.parent) ||
      ts.isUnionTypeNode(at.parent) ||
      ts.isParenthesizedTypeNode(at.parent) ||
      (ts.isTypeReferenceNode(at.parent) &&
        ts.isIdentifier(at.parent.typeName) &&
        UTILITY_TYPES.has(at.parent.typeName.text)))
  )
    at = at.parent;
  const outer = at.parent;
  return (
    outer !== undefined &&
    isAttributeType(outer as ts.TypeNode) &&
    attributeArgumentsOf(outer as ts.TypeReferenceNode).options === at
  );
}

export function isShapeLiteral(node: ts.TypeNode): node is ts.TypeLiteralNode {
  if (!ts.isTypeLiteralNode(node)) return false;
  const parent = node.parent;
  if (parent === undefined || standsInOptions(node) || standsOnlyForOptions(node)) return false;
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

export function shapeKey(members: readonly ts.TypeElement[], sourceFile: ts.SourceFile): string {
  const shapes = { literalName: (l: ts.TypeLiteralNode) => shapeNameOf(l, sourceFile) };
  const parts: string[] = [];
  for (const member of members) {
    if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name) || !member.type) {
      parts.push(`?${member.getText(sourceFile).replace(/\s+/g, '')}`);
      continue;
    }
    const optional = member.questionToken === undefined ? '' : '?';
    parts.push(
      `${member.name.text}${optional}:${resolvedFieldType(member.type, sourceFile, shapes)}`,
    );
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

export function writtenShape(literal: ts.TypeLiteralNode, sourceFile: ts.SourceFile): string {
  const parts = literal.members.map((m) =>
    m
      .getText(sourceFile)
      .replace(/[,;]\s*$/, '')
      .replace(/\s+/g, ' '),
  );
  return `{ ${parts.join('; ')} }`;
}

const KEYING = new Set<ts.Statement>();

function namedMatches(key: string, sourceFile: ts.SourceFile): readonly string[] {
  const names = new Set<string>();
  for (const stmt of sourceFile.statements) {
    const named = namedMembers(stmt);
    if (named === undefined || KEYING.has(stmt)) continue;
    KEYING.add(stmt);
    try {
      if (shapeKey(named.members, sourceFile) === key) names.add(named.name);
    } finally {
      KEYING.delete(stmt);
    }
  }
  return [...names];
}

export type ShapeAmbiguity = {
  readonly literal: ts.TypeLiteralNode;
  readonly candidates: readonly string[];
};

export function ambiguityOf(
  literal: ts.TypeLiteralNode,
  sourceFile: ts.SourceFile,
): ShapeAmbiguity | undefined {
  const matches = namedMatches(shapeKey(literal.members, sourceFile), sourceFile);
  if (matches.length < 2) return undefined;
  const named = namedByContext(literal, matches, sourceFile);
  return named.length === 1
    ? undefined
    : { literal, candidates: named.length > 1 ? named : matches };
}

export function shapeNameOf(literal: ts.TypeLiteralNode, sourceFile: ts.SourceFile): string {
  const key = shapeKey(literal.members, sourceFile);
  const matches = namedMatches(key, sourceFile);
  if (matches.length > 1) {
    const named = namedByContext(literal, matches, sourceFile);
    return named.length === 1 ? named[0]! : matches[0]!;
  }
  if (matches.length === 1) return matches[0]!;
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

export function shapeAmbiguitiesOf(sourceFile: ts.SourceFile): readonly ShapeAmbiguity[] {
  const out: ShapeAmbiguity[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) && isShapeLiteral(node)) {
      const found = ambiguityOf(node, sourceFile);
      if (found !== undefined) out.push(found);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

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
