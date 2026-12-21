import type { Declaration, Node, SourceFile, VariableDeclarationList } from 'typescript/ast';
import { getNameOfDeclaration, getTouchingPropertyName, SyntaxKind } from 'typescript/ast';
import {
  canHaveModifiers,
  isClassDeclaration,
  isConstructorDeclaration,
  isEnumDeclaration,
  isExportSpecifier,
  isFunctionDeclaration,
  isGetAccessorDeclaration,
  isHeritageClause,
  isIdentifier,
  isImportDeclaration,
  isImportSpecifier,
  isInterfaceDeclaration,
  isModifier,
  isModuleDeclaration,
  isNamedImports,
  isNamespaceImport,
  isNewExpression,
  isSetAccessorDeclaration,
  isTypeReferenceNode,
  isPropertyAccessExpression,
  isTypeAliasDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { isRemoteNode } from 'typescript/sync';

function singleDeclaredName(list: VariableDeclarationList): Node | undefined {
  const [only, ...rest] = list.declarations;
  return only !== undefined && rest.length === 0 && isIdentifier(only.name) ? only.name : undefined;
}

function importedName(declaration: Node, forRename: boolean): Node | undefined {
  if (!isImportDeclaration(declaration)) return undefined;
  const clause = declaration.importClause;
  if (clause === undefined) return forRename ? undefined : declaration.moduleSpecifier;
  const bindings = clause.namedBindings;
  if (clause.name !== undefined) return bindings === undefined ? clause.name : undefined;
  if (bindings !== undefined && isNamespaceImport(bindings)) return bindings.name;
  return bindings !== undefined && isNamedImports(bindings) && bindings.elements.length === 1
    ? bindings.elements[0]!.name
    : undefined;
}

function declarationKeywordTarget(token: Node): Node | undefined {
  const { parent } = token;
  switch (token.kind) {
    case SyntaxKind.ClassKeyword:
      return isClassDeclaration(parent) ? parent.name : undefined;
    case SyntaxKind.FunctionKeyword:
      return isFunctionDeclaration(parent) ? parent.name : undefined;
    case SyntaxKind.InterfaceKeyword:
      return isInterfaceDeclaration(parent) ? parent.name : undefined;
    case SyntaxKind.EnumKeyword:
      return isEnumDeclaration(parent) ? parent.name : undefined;
    case SyntaxKind.TypeKeyword:
      return isTypeAliasDeclaration(parent) ? parent.name : undefined;
    case SyntaxKind.NamespaceKeyword:
    case SyntaxKind.ModuleKeyword:
      return isModuleDeclaration(parent) ? parent.name : undefined;
    case SyntaxKind.GetKeyword:
    case SyntaxKind.SetKeyword:
      return isGetAccessorDeclaration(parent) || isSetAccessorDeclaration(parent)
        ? parent.name
        : undefined;
    case SyntaxKind.VarKeyword:
    case SyntaxKind.LetKeyword:
    case SyntaxKind.ConstKeyword:
      return isVariableDeclarationList(parent) ? singleDeclaredName(parent) : undefined;
    default:
      return undefined;
  }
}

function importExportKeywordTarget(token: Node, forRename: boolean): Node | undefined {
  const { parent } = token;
  switch (token.kind) {
    case SyntaxKind.AsKeyword:
      return (isImportSpecifier(parent) || isExportSpecifier(parent)) && parent.propertyName
        ? parent.name
        : isNamespaceImport(parent)
          ? parent.name
          : undefined;
    case SyntaxKind.ImportKeyword:
      return importedName(parent, forRename);
    case SyntaxKind.ConstructorKeyword:
      return forRename || !isConstructorDeclaration(parent) ? undefined : parent;
    case SyntaxKind.ExtendsKeyword:
    case SyntaxKind.ImplementsKeyword: {
      if (!isHeritageClause(parent)) return undefined;
      const first = parent.types[0];
      const name =
        first === undefined
          ? undefined
          : isTypeReferenceNode(first)
            ? first.typeName
            : first.expression;
      return name !== undefined && isPropertyAccessExpression(name) ? name.name : name;
    }
    case SyntaxKind.NewKeyword: {
      if (forRename || !isNewExpression(parent)) return undefined;
      const { expression } = parent;
      return isPropertyAccessExpression(expression) ? expression.name : expression;
    }
    default:
      return undefined;
  }
}

function adjusted(token: Node, forRename: boolean): Node {
  const { parent } = token;
  const target =
    isModifier(token) &&
    canHaveModifiers(parent) &&
    parent.modifiers?.some((m) => m.pos === token.pos)
      ? getNameOfDeclaration(parent as Declaration)
      : (declarationKeywordTarget(token) ?? importExportKeywordTarget(token, forRename));
  return target ?? token;
}

export function symbolNodeAt(
  sourceFile: SourceFile,
  offset: number,
  forRename = false,
): Node | undefined {
  const node = adjusted(getTouchingPropertyName(sourceFile, offset), forRename);
  return isRemoteNode(node) ? node : undefined;
}
