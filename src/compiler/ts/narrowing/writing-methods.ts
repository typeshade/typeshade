import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isClassLikeDeclaration,
  isElementAccessExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isMethodDeclaration,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { skipParens } from './paths.js';

export function writingMethods(sourceFile: SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  const writesThis = (body: Node): boolean => {
    let found = false;
    const visit = (n: Node): void => {
      if (found) return;
      if (isArrowFunction(n) || isFunctionExpression(n) || isFunctionDeclaration(n)) return;
      const target = isBinaryExpression(n)
        ? n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
          n.operatorToken.kind <= SyntaxKind.LastAssignment
          ? n.left
          : undefined
        : (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
            (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
          ? n.operand
          : undefined;
      if (target !== undefined) {
        let x = skipParens(target);
        while (isPropertyAccessExpression(x) || isElementAccessExpression(x)) {
          x = skipParens(x.expression);
        }
        if (x.kind === SyntaxKind.ThisKeyword) {
          found = true;
          return;
        }
      }
      n.forEachChild(visit);
    };
    visit(body);
    return found;
  };
  const visit = (n: Node): void => {
    if (isClassLikeDeclaration(n)) {
      for (const m of n.members) {
        if (isMethodDeclaration(m) && m.body !== undefined && writesThis(m.body)) {
          out.add(m.name.getText(sourceFile));
        }
        if (isSetAccessorDeclaration(m)) out.add(m.name.getText(sourceFile));
      }
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}
