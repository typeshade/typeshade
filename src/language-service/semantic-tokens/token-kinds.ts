import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBindingElement,
  isExportSpecifier,
  isExpressionWithTypeArguments,
  isHeritageClause,
  isInterfaceDeclaration,
  isPartOfTypeNode,
  isPropertyAccessExpression,
  isQualifiedName,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { NodeHandle, Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { isPickText } from '../swizzle/pick-names.js';
import type { TypeshadeSemanticTokenType } from '../types.js';

export type SymbolTokenKind =
  | 'class'
  | 'enum'
  | 'interface'
  | 'namespace'
  | 'typeParameter'
  | 'type'
  | 'parameter'
  | 'variable'
  | 'enumMember'
  | 'property'
  | 'function'
  | 'method';

export const TOKEN_TYPE_OF_KIND: Readonly<Record<SymbolTokenKind, TypeshadeSemanticTokenType>> = {
  class: 'struct',
  enum: 'type',
  interface: 'struct',
  namespace: 'type',
  typeParameter: 'type',
  type: 'type',
  parameter: 'parameter',
  variable: 'variable',
  enumMember: 'variable',
  property: 'property',
  function: 'function',
  method: 'function',
};

const KIND_OF_DECLARATION: Readonly<Partial<Record<SyntaxKind, SymbolTokenKind>>> = {
  [SyntaxKind.VariableDeclaration]: 'variable',
  [SyntaxKind.Parameter]: 'parameter',
  [SyntaxKind.PropertyDeclaration]: 'property',
  [SyntaxKind.ModuleDeclaration]: 'namespace',
  [SyntaxKind.EnumDeclaration]: 'enum',
  [SyntaxKind.EnumMember]: 'enumMember',
  [SyntaxKind.ClassDeclaration]: 'class',
  [SyntaxKind.MethodDeclaration]: 'method',
  [SyntaxKind.FunctionDeclaration]: 'function',
  [SyntaxKind.FunctionExpression]: 'function',
  [SyntaxKind.MethodSignature]: 'method',
  [SyntaxKind.GetAccessor]: 'property',
  [SyntaxKind.SetAccessor]: 'property',
  [SyntaxKind.PropertySignature]: 'property',
  [SyntaxKind.InterfaceDeclaration]: 'interface',
  [SyntaxKind.TypeAliasDeclaration]: 'type',
  [SyntaxKind.TypeParameter]: 'typeParameter',
  [SyntaxKind.PropertyAssignment]: 'property',
  [SyntaxKind.ShorthandPropertyAssignment]: 'property',
};

export function kindOfDeclarationKind(kind: SyntaxKind): SymbolTokenKind | undefined {
  return KIND_OF_DECLARATION[kind];
}

function kindOfBindingElement(view: ProgramView, handle: NodeHandle): SymbolTokenKind | undefined {
  let root = handle.resolve(view.project);
  while (root !== undefined && isBindingElement(root)) root = root.parent.parent;
  return root === undefined ? undefined : KIND_OF_DECLARATION[root.kind];
}

function inTypePosition(identifier: Node): boolean {
  let node = identifier;
  if (
    isQualifiedName(node.parent) ||
    (isPropertyAccessExpression(node.parent) && node.parent.name === node)
  ) {
    node = node.parent;
  }
  const parent = node.parent;
  if (isTypeReferenceNode(parent)) return true;
  if (isExpressionWithTypeArguments(parent)) return isHeritageClause(parent.parent);
  if (isExportSpecifier(parent)) return true;
  return (
    (isInterfaceDeclaration(parent) ||
      isTypeAliasDeclaration(parent) ||
      isTypeParameterDeclaration(parent)) &&
    parent.name === node
  );
}

function isValueName(identifier: Node): boolean {
  return (
    !isTypeAliasDeclaration(identifier.parent) &&
    !isExportSpecifier(identifier.parent) &&
    !isPartOfTypeNode(identifier)
  );
}

function kindOfFlags(flags: SymbolFlags, identifier: Node): SymbolTokenKind | undefined {
  if (flags & SymbolFlags.Class) return 'class';
  if (flags & SymbolFlags.Enum) return 'enum';
  if (flags & SymbolFlags.TypeAlias) {
    return flags & SymbolFlags.Function && isValueName(identifier) ? 'function' : 'type';
  }
  if (flags & SymbolFlags.Interface) return inTypePosition(identifier) ? 'interface' : undefined;
  if (flags & SymbolFlags.TypeParameter) return 'typeParameter';
  return undefined;
}

export function kindOfSymbol(
  view: ProgramView,
  symbol: Symbol,
  identifier: Node,
): SymbolTokenKind | undefined {
  const byFlags = kindOfFlags(symbol.flags, identifier);
  if (byFlags !== undefined) return byFlags;
  const handle = symbol.valueDeclaration ?? symbol.declarations[0];
  if (handle === undefined) {
    return symbol.flags & SymbolFlags.Property && isPickText(symbol.name) ? 'property' : undefined;
  }
  return handle.kind === SyntaxKind.BindingElement
    ? kindOfBindingElement(view, handle)
    : KIND_OF_DECLARATION[handle.kind];
}
