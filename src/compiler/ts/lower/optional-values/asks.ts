import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isNewExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isReturnStatement,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { narrowingAt } from '../../narrowing.js';
import { isListTarget } from '../../narrowing/list-targets.js';
import { takesAbsent } from '../../narrowing/absent-sources.js';

export type Asks = 'asked' | 'handed on' | 'no';

const EQUALITIES: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.EqualsEqualsToken,
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
]);

const isAccess = (n: Node): n is Expression & { readonly expression: Expression } =>
  isPropertyAccessExpression(n) || isElementAccessExpression(n);

function isLinkOfChain(up: Node, at: Node): boolean {
  if (!isAccess(up) || up.expression !== at) return false;
  let x: Node = at;
  while (isAccess(x)) {
    if ((x as { readonly questionDotToken?: Node }).questionDotToken !== undefined) return true;
    x = x.expression;
  }
  return false;
}

export function asksOf(node: Expression): Asks {
  let at: Node = node;
  for (let up = at.parent; ; at = up, up = up.parent) {
    if (
      isParenthesizedExpression(up) ||
      isNonNullExpression(up) ||
      isAsExpression(up) ||
      isSatisfiesExpression(up) ||
      (isConditionalExpression(up) && up.condition !== at) ||
      isLinkOfChain(up, at)
    )
      continue;
    if (isAccess(up) && up.expression === at)
      return (up as { readonly questionDotToken?: Node }).questionDotToken === undefined
        ? 'no'
        : 'asked';
    if (isBinaryExpression(up)) {
      const op = up.operatorToken.kind;
      if (EQUALITIES.has(op)) return 'asked';
      if (op === SyntaxKind.QuestionQuestionEqualsToken)
        return up.left === at ? 'asked' : 'handed on';
      if (op === SyntaxKind.EqualsToken) return up.left === at ? 'no' : 'handed on';
      if (op !== SyntaxKind.QuestionQuestionToken) return 'no';
      if (up.left === at) return 'asked';
      continue;
    }
    return isVariableDeclaration(up) ||
      isReturnStatement(up) ||
      isArrowFunction(up) ||
      isCallExpression(up) ||
      isNewExpression(up) ||
      isArrayLiteralExpression(up) ||
      isPropertyAssignment(up) ||
      isShorthandPropertyAssignment(up)
      ? 'handed on'
      : 'no';
  }
}

export const mayTakeAbsent = (node: Expression, sourceFile: SourceFile): boolean =>
  takesAbsent(node, (id) =>
    isListTarget(id, sourceFile) ? undefined : narrowingAt(sourceFile, id),
  );
