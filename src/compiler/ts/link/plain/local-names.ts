import type { BindingName, Node, Statement } from 'typescript/ast';
import {
  isBlock,
  isCaseClause,
  isCatchClause,
  isClassDeclaration,
  isDefaultClause,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionLikeDeclaration,
  isIdentifier,
  isModuleBlock,
  isOmittedExpression,
  isSourceFile,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';

export function boundNames(name: BindingName): string[] {
  if (isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    isOmittedExpression(element) || element.name === undefined ? [] : boundNames(element.name),
  );
}

function statementDeclares(statement: Statement, name: string): boolean {
  if (isVariableStatement(statement)) {
    return statement.declarationList.declarations.some((d) => boundNames(d.name).includes(name));
  }
  if (isFunctionDeclaration(statement) || isClassDeclaration(statement)) {
    return statement.name?.text === name;
  }
  return false;
}

function scopeDeclares(scope: Node, name: string): boolean {
  if (isBlock(scope) || isModuleBlock(scope) || isCaseClause(scope) || isDefaultClause(scope)) {
    return scope.statements.some((s) => statementDeclares(s, name));
  }
  if (isForStatement(scope) || isForOfStatement(scope) || isForInStatement(scope)) {
    const list = scope.initializer;
    return (
      list !== undefined &&
      isVariableDeclarationList(list) &&
      list.declarations.some((d) => boundNames(d.name).includes(name))
    );
  }
  if (isCatchClause(scope)) {
    const variable = scope.variableDeclaration;
    return variable !== undefined && boundNames(variable.name).includes(name);
  }
  if (isFunctionLikeDeclaration(scope)) {
    return scope.parameters.some((p) => boundNames(p.name).includes(name));
  }
  return false;
}

export function declaresLocally(use: Node, name: string): boolean {
  for (let n = use.parent; n !== undefined && !isSourceFile(n); n = n.parent) {
    if (scopeDeclares(n, name)) return true;
  }
  return false;
}
