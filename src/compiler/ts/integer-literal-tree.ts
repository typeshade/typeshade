// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Identifier, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { isIntegerWritten } from './integer-written.js';
import { isIntegerWrittenRead } from './abstract-const.js';
import { declarationOf, functionAround } from './lower/closures.js';

export function isIntegerLiteralNode(node: Expression): boolean {
  if (isParenthesizedExpression(node)) return isIntegerLiteralNode(node.expression);
  if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken) {
    return isIntegerLiteralNode(node.operand);
  }
  return (isNumericLiteral(node) && isIntegerWritten(node)) || isIntegerWrittenRead(node);
}

export function isIntegerLiteralTree(node: Expression, withRemainder = false): boolean {
  if (isParenthesizedExpression(node)) return isIntegerLiteralTree(node.expression, withRemainder);
  if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken) {
    return isIntegerLiteralTree(node.operand, withRemainder);
  }
  if (isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    const arith =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.SlashToken ||
      (withRemainder && k === SyntaxKind.PercentToken);
    return (
      arith &&
      isIntegerLiteralTree(node.left, withRemainder) &&
      isIntegerLiteralTree(node.right, withRemainder)
    );
  }
  return isIntegerLiteralNode(node);
}

function isSelectCall(node: CallExpression): boolean {
  const callee = node.expression;
  return (
    isIdentifier(callee) &&
    callee.text === 'select' &&
    node.arguments.length === 3 &&
    declarationOf(callee) === undefined
  );
}

type NamedAs = (id: Identifier) => boolean;

function isWrittenNumberName(id: Identifier, seen: Set<Node>, named: NamedAs): boolean {
  const decl = declarationOf(id);
  if (decl === undefined || !isVariableDeclaration(decl) || seen.has(decl)) return false;
  if (decl.initializer === undefined || !isIdentifier(decl.name)) return false;
  if (decl.type !== undefined && decl.type.kind !== SyntaxKind.NumberKeyword) return false;
  const list = decl.parent;
  if (
    !isVariableDeclarationList(list) ||
    !isVariableStatement(list.parent) ||
    (list.flags & (NodeFlags.Let | NodeFlags.Const)) === 0
  )
    return false;
  if ((list.flags & NodeFlags.Const) === 0 && functionAround(decl) === undefined) return false;
  seen.add(decl);
  const holds = integerWrittenValue(decl.initializer, true, seen, named);
  seen.delete(decl);
  return holds;
}

function integerWrittenValue(
  node: Expression,
  inArm: boolean,
  seen: Set<Node>,
  named: NamedAs,
): boolean {
  const next = (at: Expression, arm = inArm): boolean => integerWrittenValue(at, arm, seen, named);
  if (isParenthesizedExpression(node)) return next(node.expression);
  if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken) {
    return next(node.operand);
  }
  if (isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    return (
      (k === SyntaxKind.PlusToken ||
        k === SyntaxKind.MinusToken ||
        k === SyntaxKind.AsteriskToken ||
        k === SyntaxKind.SlashToken) &&
      next(node.left) &&
      next(node.right)
    );
  }
  if (isConditionalExpression(node)) return next(node.whenTrue, true) && next(node.whenFalse, true);
  if (isCallExpression(node) && isSelectCall(node)) {
    return next(node.arguments[0]!, true) && next(node.arguments[1]!, true);
  }
  return (
    isIntegerLiteralNode(node) ||
    (isIdentifier(node) && (named(node) || (inArm && isWrittenNumberName(node, seen, named))))
  );
}

export function isIntegerWrittenValue(node: Expression, named: NamedAs = () => false): boolean {
  return integerWrittenValue(node, false, new Set(), named);
}

export function isIntegerSelection(node: Expression, named: NamedAs = () => false): boolean {
  if (!isIntegerWrittenValue(node, named)) return false;
  let found = false;
  const visit = (at: Node): void => {
    if (isConditionalExpression(at) || (isCallExpression(at) && isSelectCall(at))) {
      found = true;
    }
    if (!found) at.forEachChild(visit);
  };
  visit(node);
  return found;
}
