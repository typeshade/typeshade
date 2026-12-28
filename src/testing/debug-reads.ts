import type { Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBindingElement,
  isBlock,
  isCallExpression,
  isCaseBlock,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isSwitchStatement,
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { SourceSpan } from '../core/ir/span.js';

export function statementAt(file: SourceFile, span: SourceSpan): Node | undefined {
  const find = (n: Node): Node | undefined => {
    if (n.getStart(file) === span.start && n.end === span.start + span.length) return n;
    return n.forEachChild(find);
  };
  return find(file);
}

export function localReads(file: SourceFile, statement: Node): string[] {
  if (isForStatement(statement) || isForOfStatement(statement) || isForInStatement(statement))
    return [];
  const about =
    isIfStatement(statement) || isSwitchStatement(statement) ? statement.expression : statement;
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (isTypeNode(n) || isFunctionLike(n)) return;
    if (isPropertyAccessExpression(n)) return visit(n.expression);
    if (isCallExpression(n) && isIdentifier(n.expression)) return n.arguments.forEach(visit);
    if (isIdentifier(n)) {
      const declared = declarationOfRead(n.text, n);
      if (declared === undefined || isFunctionValue(declared)) return;
      if (declared.getStart(file) >= statement.getStart(file) && declared.end <= statement.end)
        return;
      out.add(n.text);
      return;
    }
    n.forEachChild(visit);
  };
  visit(about);
  return [...out];
}

const isFunctionValue = (n: Node): boolean =>
  isFunctionDeclaration(n) ||
  (isVariableDeclaration(n) &&
    n.initializer !== undefined &&
    (isArrowFunction(n.initializer) || isFunctionExpression(n.initializer)));

function declarationOfRead(name: string, from: Node): Node | undefined {
  for (let scope = from.parent; scope.parent !== undefined; scope = scope.parent) {
    if (!isBlock(scope) && !isCaseBlock(scope) && !isForStatement(scope))
      if (!isForOfStatement(scope) && !isFunctionLike(scope)) continue;
    const found = declaredIn(scope, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function declaredIn(scope: Node, name: string): Node | undefined {
  const find = (n: Node): Node | undefined => {
    if (
      (isVariableDeclaration(n) || isParameterDeclaration(n) || isBindingElement(n)) &&
      n.name !== undefined &&
      isIdentifier(n.name) &&
      n.name.text === name
    )
      return n;
    if (isFunctionDeclaration(n) && n.name?.text === name) return n;
    if (isBlock(n) || isCaseBlock(n) || isFunctionLike(n)) return undefined;
    if (isForStatement(n) || isForOfStatement(n)) return undefined;
    return n.forEachChild(find);
  };
  return scope.forEachChild(find);
}
