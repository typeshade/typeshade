import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { BindingName, Block, Identifier, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isConstructorDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isHeritageClause,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isMethodDeclaration,
  isModuleDeclaration,
  isOmittedExpression,
  isSetAccessorDeclaration,
  isSourceFile,
  isVariableStatement,
  isWithStatement,
} from 'typescript/ast/is';
import type { FunctionLikeDeclaration } from 'typescript/ast';
import { topStatementOf } from './statements.js';

export type LocalBinding = (id: Identifier) => boolean;

const VALUE_PARENTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.ArrayLiteralExpression,
  SyntaxKind.ArrowFunction,
  SyntaxKind.BinaryExpression,
  SyntaxKind.CallExpression,
  SyntaxKind.ConditionalExpression,
  SyntaxKind.ElementAccessExpression,
  SyntaxKind.ExpressionStatement,
  SyntaxKind.ForStatement,
  SyntaxKind.IfStatement,
  SyntaxKind.NewExpression,
  SyntaxKind.ParenthesizedExpression,
  SyntaxKind.PostfixUnaryExpression,
  SyntaxKind.PrefixUnaryExpression,
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.PropertyAssignment,
  SyntaxKind.ReturnStatement,
  SyntaxKind.SwitchStatement,
  SyntaxKind.VariableDeclaration,
  SyntaxKind.WhileStatement,
]);

function isFunctionLike(node: Node): node is FunctionLikeDeclaration {
  return (
    isFunctionDeclaration(node) ||
    isFunctionExpression(node) ||
    isArrowFunction(node) ||
    isMethodDeclaration(node) ||
    isConstructorDeclaration(node) ||
    isGetAccessorDeclaration(node) ||
    isSetAccessorDeclaration(node)
  );
}

function addNames(name: BindingName, out: Set<string>): void {
  if (isIdentifier(name)) out.add(name.text);
  else {
    for (const e of name.elements) {
      if (!isOmittedExpression(e) && e.name !== undefined) addNames(e.name, out);
    }
  }
}

function inFunction(node: Node): boolean {
  for (let at = node.parent; !isSourceFile(at); at = at.parent) {
    if (isFunctionLike(at)) return true;
  }
  return false;
}

function declaredIn(block: Block): ReadonlySet<string> | undefined {
  const names = new Set<string>();
  const hoisted = inFunction(block);
  for (const statement of block.statements) {
    if (isImportDeclaration(statement) || isImportEqualsDeclaration(statement)) return undefined;
    if (!isVariableStatement(statement)) continue;
    const list = statement.declarationList;
    if ((list.flags & NodeFlags.BlockScoped) === 0 && !hoisted) continue;
    for (const declaration of list.declarations) addNames(declaration.name, names);
  }
  return names;
}

function parametersOf(node: FunctionLikeDeclaration): ReadonlySet<string> {
  const names = new Set<string>();
  for (const parameter of node.parameters) addNames(parameter.name, names);
  return names;
}

export function createLocalBinding(): LocalBinding {
  const scopes = new Map<Node, ReadonlySet<string> | undefined>();
  const namesOf = (
    node: Block | FunctionLikeDeclaration,
    read: () => ReadonlySet<string> | undefined,
  ): ReadonlySet<string> | undefined => {
    if (!scopes.has(node)) scopes.set(node, read());
    return scopes.get(node);
  };
  return (id) => {
    const name = id.text;
    if (name === 'arguments' || !VALUE_PARENTS.has(id.parent.kind)) return false;
    // Why: the checker gives a variable declared anywhere inside a top-level variable
    // statement the standing of a top-level declaration, so such a name is left to it.
    const top = topStatementOf(id);
    if (top === undefined || isVariableStatement(top)) return false;
    let found = false;
    for (let child: Node = id, at = id.parent; !isSourceFile(at); child = at, at = at.parent) {
      // Why: `extends L.K` reads L as a namespace, which a local value L does not hide.
      if (isHeritageClause(at)) return false;
      if (isModuleDeclaration(at) || isEnumDeclaration(at) || isWithStatement(at)) return false;
      if (found) continue;
      if (isBlock(at)) {
        const names = namesOf(at, () => declaredIn(at));
        if (names === undefined) return false;
        found = names.has(name);
      } else if (isFunctionLike(at) && at.body === child) {
        found = namesOf(at, () => parametersOf(at))!.has(name);
      }
    }
    return found;
  };
}
