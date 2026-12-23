import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  ParameterDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isNonNullExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isSpreadElement,
} from 'typescript/ast/is';
import { identifiersNamed } from '../syntax-lookup.js';

export type Held = VariableDeclaration | ParameterDeclaration;

export interface Store {
  readonly at: Node;
  readonly target: Expression;
  readonly operator?: SyntaxKind;
  readonly value?: Expression;
}

export interface Uses {
  readonly names: readonly Identifier[];
  readonly stores: readonly Store[];
  readonly shared: boolean;
}

const isAssignment = (k: SyntaxKind): boolean =>
  k >= SyntaxKind.FirstAssignment && k <= SyntaxKind.LastAssignment;

function accessTop(id: Identifier): Expression {
  let n: Expression = id;
  for (let p = n.parent; ; p = n.parent) {
    const reaches =
      isParenthesizedExpression(p) ||
      isNonNullExpression(p) ||
      ((isPropertyAccessExpression(p) || isElementAccessExpression(p)) && p.expression === n);
    if (!reaches) return n;
    n = p as Expression;
  }
}

function patternTarget(n: Node): boolean {
  let at: Node = n;
  for (let p = at.parent; p !== undefined; at = p, p = at.parent) {
    if ((isForOfStatement(p) || isForInStatement(p)) && p.initializer === at) return true;
    if (isBinaryExpression(p) && p.left === at) {
      return p.operatorToken.kind === SyntaxKind.EqualsToken;
    }
    const passes =
      isParenthesizedExpression(p) ||
      isSpreadElement(p) ||
      isSpreadAssignment(p) ||
      isArrayLiteralExpression(p) ||
      isObjectLiteralExpression(p) ||
      isShorthandPropertyAssignment(p) ||
      (isPropertyAssignment(p) && p.initializer === at);
    if (!passes) return false;
  }
  return false;
}

function storeAt(target: Expression): Store | undefined {
  const p = target.parent;
  if (isBinaryExpression(p) && p.left === target && isAssignment(p.operatorToken.kind)) {
    return { at: p, target, operator: p.operatorToken.kind, value: p.right };
  }
  if (
    (isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p)) &&
    (p.operator === SyntaxKind.PlusPlusToken || p.operator === SyntaxKind.MinusMinusToken)
  ) {
    return { at: p, target, operator: p.operator };
  }
  return patternTarget(target) ? { at: target, target } : undefined;
}

export const storeOf = (id: Identifier): Store | undefined => storeAt(accessTop(id));

const readsElement = (id: Identifier): boolean => {
  let n: Node = id;
  while (isParenthesizedExpression(n.parent) || isNonNullExpression(n.parent)) n = n.parent;
  const p = n.parent;
  return (
    (isElementAccessExpression(p) && p.expression === n) ||
    (isPropertyAccessExpression(p) && p.expression === n && p.name.text === 'length')
  );
};

export function usesOf(d: Held, declarationOf: (name: string, at: Node) => Node | undefined): Uses {
  const name = (d.name as Identifier).text;
  const ids = identifiersNamed(d.getSourceFile(), name).filter(
    (id) => id !== d.name && declarationOf(name, id) === d,
  );
  const stores = ids.flatMap((id) => storeOf(id) ?? []);
  return { names: ids, stores, shared: ids.some((id) => !readsElement(id)) };
}
