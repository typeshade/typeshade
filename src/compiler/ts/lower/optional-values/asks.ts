import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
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
import { underAssertions } from '../../narrowing/absent-sources.js';
import { takesCleared } from '../../narrowing/list-targets.js';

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

function readerOf(node: Expression): { readonly asks: Asks; readonly by: Node } {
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
      return {
        asks:
          (up as { readonly questionDotToken?: Node }).questionDotToken === undefined
            ? 'no'
            : 'asked',
        by: up,
      };
    if (isBinaryExpression(up)) {
      const op = up.operatorToken.kind;
      if (EQUALITIES.has(op)) return { asks: 'asked', by: up };
      if (op === SyntaxKind.QuestionQuestionEqualsToken)
        return { asks: up.left === at ? 'asked' : 'handed on', by: up };
      if (op === SyntaxKind.EqualsToken)
        return { asks: up.left === at ? 'no' : 'handed on', by: up };
      if (op !== SyntaxKind.QuestionQuestionToken) return { asks: 'no', by: up };
      if (up.left === at) return { asks: 'asked', by: up };
      continue;
    }
    const isHandedOn =
      isVariableDeclaration(up) ||
      isReturnStatement(up) ||
      isArrowFunction(up) ||
      isCallExpression(up) ||
      isNewExpression(up) ||
      isArrayLiteralExpression(up) ||
      isPropertyAssignment(up) ||
      isShorthandPropertyAssignment(up);
    return { asks: isHandedOn ? 'handed on' : 'no', by: up };
  }
}

export function isAskedByAChoice(node: Expression): boolean {
  const { by } = readerOf(node);
  return isAskedAsItIs(node) && !(isBinaryExpression(by) && EQUALITIES.has(by.operatorToken.kind));
}

export function isAskedAsItIs(node: Expression): boolean {
  const { asks, by } = readerOf(node);
  for (let at: Node = node; at !== by; at = at.parent)
    if (isAsExpression(at) || isSatisfiesExpression(at)) return false;
  return asks === 'asked';
}

export const asksOf = (node: Expression): Asks => readerOf(node).asks;

export function isHandedToAnotherPlace(
  node: Expression,
  keepsState: (target: Identifier) => boolean,
): boolean {
  const { asks, by } = readerOf(node);
  if (asks !== 'handed on') return false;
  if (isVariableDeclaration(by)) return by.type !== undefined;
  const isAssigned = isBinaryExpression(by) && by.operatorToken.kind === SyntaxKind.EqualsToken;
  const target = isAssigned ? underAssertions(by.left) : undefined;
  return target === undefined || !isIdentifier(target) || !keepsState(target);
}

export const mayTakeAbsent = (node: Expression, sourceFile: SourceFile): boolean =>
  takesCleared(node, sourceFile, (id) => narrowingAt(sourceFile, id));
