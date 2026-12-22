import type { SourceFile, TypeLiteralNode, TypeNode } from 'typescript/ast';
import {
  isArrayTypeNode,
  isIdentifier,
  isParenthesizedTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { libraryFieldType } from './library-field-type.js';
import { fileRunTable } from '../source-file/run-state.js';

export type ShapeResolver = {
  readonly literalName: (literal: TypeLiteralNode) => string;
};

type AliasTable = ReadonlyMap<string, TypeNode>;

const ALIASES = fileRunTable<AliasTable>();

function aliasesOf(sourceFile: SourceFile): AliasTable {
  const known = ALIASES.get(sourceFile);
  if (known !== undefined) return known;
  const table = new Map<string, TypeNode>();
  for (const stmt of sourceFile.statements) {
    if (
      isTypeAliasDeclaration(stmt) &&
      stmt.typeParameters === undefined &&
      !isTypeLiteralNode(stmt.type) &&
      !table.has(stmt.name.text)
    )
      table.set(stmt.name.text, stmt.type);
  }
  ALIASES.set(sourceFile, table);
  return table;
}

export function resolvedFieldType(
  node: TypeNode,
  sourceFile: SourceFile,
  shapes: ShapeResolver,
  seen: ReadonlySet<string> = new Set(),
): string {
  if (isTypeLiteralNode(node)) return shapes.literalName(node);
  if (isParenthesizedTypeNode(node)) return resolvedFieldType(node.type, sourceFile, shapes, seen);
  if (isArrayTypeNode(node))
    return `${resolvedFieldType(node.elementType, sourceFile, shapes, seen)}[]`;
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) {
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
