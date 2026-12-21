import { ts } from '../api/index.js';
import { libraryFieldType } from './library-field-type.js';

export type ShapeResolver = {
  readonly literalName: (literal: ts.TypeLiteralNode) => string;
};

type AliasTable = ReadonlyMap<string, ts.TypeNode>;

const ALIASES = new WeakMap<ts.SourceFile, AliasTable>();

function aliasesOf(sourceFile: ts.SourceFile): AliasTable {
  const known = ALIASES.get(sourceFile);
  if (known !== undefined) return known;
  const table = new Map<string, ts.TypeNode>();
  for (const stmt of sourceFile.statements) {
    if (
      ts.isTypeAliasDeclaration(stmt) &&
      stmt.typeParameters === undefined &&
      !ts.isTypeLiteralNode(stmt.type) &&
      !table.has(stmt.name.text)
    )
      table.set(stmt.name.text, stmt.type);
  }
  ALIASES.set(sourceFile, table);
  return table;
}

export function resolvedFieldType(
  node: ts.TypeNode,
  sourceFile: ts.SourceFile,
  shapes: ShapeResolver,
  seen: ReadonlySet<string> = new Set(),
): string {
  if (ts.isTypeLiteralNode(node)) return shapes.literalName(node);
  if (ts.isParenthesizedTypeNode(node))
    return resolvedFieldType(node.type, sourceFile, shapes, seen);
  if (ts.isArrayTypeNode(node))
    return `${resolvedFieldType(node.elementType, sourceFile, shapes, seen)}[]`;
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
    const name = node.typeName.text;
    const target = node.typeArguments === undefined ? aliasesOf(sourceFile).get(name) : undefined;
    if (target !== undefined && !seen.has(name))
      return resolvedFieldType(target, sourceFile, shapes, new Set([...seen, name]));
    const args = (node.typeArguments ?? []).map((a) =>
      resolvedFieldType(a, sourceFile, shapes, seen),
    );
    const library = libraryFieldType(name, args);
    if (library !== undefined) return library;
    if (node.typeArguments === undefined) return name;
    return `${name}<${args.join(',')}>`;
  }
  return node.getText(sourceFile).replace(/\s+/g, '');
}
