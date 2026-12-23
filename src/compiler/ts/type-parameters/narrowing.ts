import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isNewExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isReturnStatement,
  isSwitchStatement,
  isTypeOfExpression,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';

const COMPARES: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.EqualsEqualsToken,
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.InstanceOfKeyword,
  SyntaxKind.InKeyword,
]);

export const THIS = 'this';

const unwrapped = (e: Expression): Expression =>
  isParenthesizedExpression(e) || isNonNullExpression(e) ? unwrapped(e.expression) : e;

function addNamesIn(n: Node, out: Set<string>): void {
  if (isCallExpression(n) || isNewExpression(n)) return;
  if (isPropertyAccessExpression(n) || isElementAccessExpression(n)) {
    const of = unwrapped(n.expression);
    if (of.kind === SyntaxKind.ThisKeyword) {
      const field = isPropertyAccessExpression(n) ? n.name : n.argumentExpression;
      const isName = isIdentifier(field) || isPrivateIdentifier(field);
      out.add(
        (isName && isPropertyAccessExpression(n)) || isStringLiteralLikeNode(field)
          ? field.text
          : THIS,
      );
      return;
    }
    if (isPropertyAccessExpression(n) && isIdentifier(of)) return;
  }
  if (n.kind === SyntaxKind.ThisKeyword) out.add(THIS);
  if (isIdentifier(n)) out.add(n.text);
  n.forEachChild((child) => addNamesIn(child, out));
}

const ARITHMETIC: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

function canBeATest(call: CallExpression, isAmbient: (callee: Expression) => boolean): boolean {
  let at: Node = call;
  while (isParenthesizedExpression(at.parent) || isNonNullExpression(at.parent)) at = at.parent;
  const { parent } = at;
  if (isBinaryExpression(parent)) return !ARITHMETIC.has(parent.operatorToken.kind);
  if (isCallExpression(parent) && parent.expression !== at) return !isAmbient(parent.expression);
  return !(
    isReturnStatement(parent) ||
    isPropertyAccessExpression(parent) ||
    isElementAccessExpression(parent)
  );
}

export function testedNames(
  within: Node,
  isAmbient: (callee: Expression) => boolean,
): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (isBinaryExpression(n) && COMPARES.has(n.operatorToken.kind)) {
      addNamesIn(n.left, out);
      addNamesIn(n.right, out);
    }
    if (isTypeOfExpression(n) || isSwitchStatement(n)) addNamesIn(n.expression, out);
    if (isCallExpression(n) && !isAmbient(n.expression) && canBeATest(n, isAmbient)) {
      const { expression } = n;
      if (isPropertyAccessExpression(expression)) {
        const of = unwrapped(expression.expression);
        addNamesIn(of, out);
      }
      for (const argument of n.arguments) addNamesIn(argument, out);
    }
    n.forEachChild(visit);
  };
  visit(within);
  return out;
}
