import { NodeFlags } from 'typescript/ast';
import type {
  Declaration,
  Expression,
  Node,
  ObjectLiteralExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isAsExpression,
  isCallExpression,
  isClassDeclaration,
  isConstructorDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isModuleDeclaration,
  isNumericLiteral,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSetAccessorDeclaration,
  isStringLiteral,
  isStringLiteralLikeNode,
  isTypeAliasDeclaration,
  isTypeAssertion,
  isTypeLiteralNode,
  isVariableStatement,
} from 'typescript/ast/is';
import { getNameOfDeclaration } from 'typescript/ast/utils';

export type Declarations = ReadonlyMap<string, readonly Node[]>;

function add(map: Map<string, Node[]>, name: string, node: Node): void {
  const known = map.get(name);
  if (known) known.push(node);
  else map.set(name, [node]);
}

function nameText(name: Node | undefined): string | undefined {
  if (name === undefined) return undefined;
  if (isIdentifier(name) || isStringLiteral(name) || isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

export function topLevel(source: SourceFile): Declarations {
  const map = new Map<string, Node[]>();
  for (const statement of source.statements) {
    if (isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (isIdentifier(declaration.name)) add(map, declaration.name.text, statement);
      }
    } else if (
      isFunctionDeclaration(statement) ||
      isClassDeclaration(statement) ||
      isInterfaceDeclaration(statement) ||
      isTypeAliasDeclaration(statement) ||
      isEnumDeclaration(statement) ||
      isModuleDeclaration(statement)
    ) {
      const name = nameText(statement.name);
      if (name !== undefined) add(map, name, statement);
    }
  }
  return map;
}

function objectLiteralOf(node: Expression | undefined): ObjectLiteralExpression | undefined {
  let current = node;
  while (
    current !== undefined &&
    (isParenthesizedExpression(current) ||
      isAsExpression(current) ||
      isSatisfiesExpression(current) ||
      isTypeAssertion(current))
  ) {
    current = current.expression;
  }
  return current !== undefined && isObjectLiteralExpression(current) ? current : undefined;
}

function membersOfDeclaration(declaration: Node): readonly Node[] {
  if (isClassDeclaration(declaration) || isInterfaceDeclaration(declaration)) {
    return declaration.members;
  }
  if (isEnumDeclaration(declaration)) return declaration.members;
  if (isTypeAliasDeclaration(declaration) && isTypeLiteralNode(declaration.type)) {
    return declaration.type.members;
  }
  if (isVariableStatement(declaration)) {
    const isConst = (declaration.declarationList.flags & NodeFlags.Const) !== 0;
    const literal = isConst
      ? objectLiteralOf(declaration.declarationList.declarations[0]?.initializer)
      : undefined;
    return literal === undefined ? [] : literal.properties;
  }
  return [];
}

export function membersOf(declarations: readonly Node[]): Declarations {
  const map = new Map<string, Node[]>();
  for (const declaration of declarations) {
    for (const member of membersOfDeclaration(declaration)) {
      const name = isConstructorDeclaration(member)
        ? 'constructor'
        : nameText(getNameOfDeclaration(member as Declaration));
      if (name !== undefined) add(map, name, member);
    }
  }
  return map;
}

const isOverloadable = (node: Node): boolean =>
  isFunctionDeclaration(node) ||
  isMethodDeclaration(node) ||
  isMethodSignatureDeclaration(node) ||
  isConstructorDeclaration(node) ||
  isGetAccessorDeclaration(node) ||
  isSetAccessorDeclaration(node);

export const isMergeable = (nodes: readonly Node[]): boolean =>
  nodes.length > 1 && nodes.every(isOverloadable);

export function testCalls(source: SourceFile): { title: string; node: Node }[] {
  const found: { title: string; node: Node }[] = [];
  const rootName = (expression: Expression): string | undefined => {
    if (isIdentifier(expression)) return expression.text;
    if (isPropertyAccessExpression(expression)) return rootName(expression.expression);
    return undefined;
  };
  const visit = (node: Node): void => {
    if (isCallExpression(node)) {
      const root = rootName(node.expression);
      const first = node.arguments[0];
      if (
        (root === 'describe' || root === 'it' || root === 'test') &&
        first !== undefined &&
        isStringLiteralLikeNode(first)
      ) {
        found.push({ title: first.text, node });
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}
