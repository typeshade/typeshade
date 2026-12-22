import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';

export const skipParens = (e: Expression): Expression => {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
};

export function assignedNames(body: Node, after: number): Set<string> {
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (isBinaryExpression(n)) {
      const k = n.operatorToken.kind;
      if (
        k >= SyntaxKind.FirstAssignment &&
        k <= SyntaxKind.LastAssignment &&
        n.getStart() >= after
      ) {
        const root = rootOf(n.left);
        if (root !== undefined) out.add(root.text);
      }
    }
    if (
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken) &&
      n.getStart() >= after
    ) {
      const root = rootOf(n.operand);
      if (root !== undefined) out.add(root.text);
    }
    n.forEachChild(visit);
  };
  visit(body);
  return out;
}

export function rootOf(e: Expression): Identifier | undefined {
  let x = skipParens(e);
  while (isPropertyAccessExpression(x) && x.questionDotToken === undefined) {
    x = skipParens(x.expression);
  }
  return isIdentifier(x) ? x : undefined;
}

export function pathText(e: Expression): string | undefined {
  const x = skipParens(e);
  if (isIdentifier(x)) return '';
  if (isPropertyAccessExpression(x) && x.questionDotToken === undefined) {
    const base = pathText(x.expression);
    if (base === undefined) return undefined;
    return base === '' ? x.name.text : `${base}.${x.name.text}`;
  }
  return undefined;
}
