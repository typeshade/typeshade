// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { ts } from './api/index.js';
import { isIntegerWritten } from './integer-written.js';
import { isIntegerWrittenRead } from './abstract-const.js';
import { declarationOf, functionAround } from './lower/closures.js';

export function isIntegerLiteralNode(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return isIntegerLiteralNode(node.expression);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return isIntegerLiteralNode(node.operand);
  }
  return (ts.isNumericLiteral(node) && isIntegerWritten(node)) || isIntegerWrittenRead(node);
}

export function isIntegerLiteralTree(node: ts.Expression, withRemainder = false): boolean {
  if (ts.isParenthesizedExpression(node))
    return isIntegerLiteralTree(node.expression, withRemainder);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return isIntegerLiteralTree(node.operand, withRemainder);
  }
  if (ts.isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    const arith =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.SlashToken ||
      (withRemainder && k === ts.SyntaxKind.PercentToken);
    return (
      arith &&
      isIntegerLiteralTree(node.left, withRemainder) &&
      isIntegerLiteralTree(node.right, withRemainder)
    );
  }
  return isIntegerLiteralNode(node);
}

function isSelectCall(node: ts.CallExpression): boolean {
  const callee = node.expression;
  return (
    ts.isIdentifier(callee) &&
    callee.text === 'select' &&
    node.arguments.length === 3 &&
    declarationOf(callee) === undefined
  );
}

type NamedAs = (id: ts.Identifier) => boolean;

function isWrittenNumberName(id: ts.Identifier, seen: Set<ts.Node>, named: NamedAs): boolean {
  const decl = declarationOf(id);
  if (decl === undefined || !ts.isVariableDeclaration(decl) || seen.has(decl)) return false;
  if (decl.initializer === undefined || !ts.isIdentifier(decl.name)) return false;
  if (decl.type !== undefined && decl.type.kind !== ts.SyntaxKind.NumberKeyword) return false;
  const list = decl.parent;
  if (
    !ts.isVariableDeclarationList(list) ||
    !ts.isVariableStatement(list.parent) ||
    (list.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0
  )
    return false;
  if ((list.flags & ts.NodeFlags.Const) === 0 && functionAround(decl) === undefined) return false;
  seen.add(decl);
  const holds = integerWrittenValue(decl.initializer, true, seen, named);
  seen.delete(decl);
  return holds;
}

function integerWrittenValue(
  node: ts.Expression,
  inArm: boolean,
  seen: Set<ts.Node>,
  named: NamedAs,
): boolean {
  const next = (at: ts.Expression, arm = inArm): boolean =>
    integerWrittenValue(at, arm, seen, named);
  if (ts.isParenthesizedExpression(node)) return next(node.expression);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return next(node.operand);
  }
  if (ts.isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    return (
      (k === ts.SyntaxKind.PlusToken ||
        k === ts.SyntaxKind.MinusToken ||
        k === ts.SyntaxKind.AsteriskToken ||
        k === ts.SyntaxKind.SlashToken) &&
      next(node.left) &&
      next(node.right)
    );
  }
  if (ts.isConditionalExpression(node))
    return next(node.whenTrue, true) && next(node.whenFalse, true);
  if (ts.isCallExpression(node) && isSelectCall(node)) {
    return next(node.arguments[0]!, true) && next(node.arguments[1]!, true);
  }
  return (
    isIntegerLiteralNode(node) ||
    (ts.isIdentifier(node) && (named(node) || (inArm && isWrittenNumberName(node, seen, named))))
  );
}

export function isIntegerWrittenValue(node: ts.Expression, named: NamedAs = () => false): boolean {
  return integerWrittenValue(node, false, new Set(), named);
}

export function isIntegerSelection(node: ts.Expression, named: NamedAs = () => false): boolean {
  if (!isIntegerWrittenValue(node, named)) return false;
  let found = false;
  const visit = (at: ts.Node): void => {
    if (ts.isConditionalExpression(at) || (ts.isCallExpression(at) && isSelectCall(at))) {
      found = true;
    }
    if (!found) ts.forEachChild(at, visit);
  };
  visit(node);
  return found;
}
