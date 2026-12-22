import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, ReturnStatement } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isFunctionLike,
  isIdentifier,
  isPrefixUnaryExpression,
  isReturnStatement,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from './declaration-of.js';
import { functionNamed } from './callee-at.js';
import { carriedParts, genericArgument } from './carried-parts.js';
import {
  constantTree,
  isShift,
  skipParenNodes,
  writtenBitTree,
  writtenNumber,
  writtenResultText,
  writtenTypeText,
} from './written-syntax.js';

export function kindlessSource(node: Expression, depth = 0): boolean {
  const n = skipParenNodes(node);
  const sourceFile = n.getSourceFile();
  if (depth > 16) return false;
  const part = (e: Expression) =>
    writtenNumber(e) !== undefined || writtenBitTree(e) || inferredInteger(e, depth + 1);
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return kindlessSource(n.left, depth + 1);
    }
    const op =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.BarToken ||
      k === SyntaxKind.AmpersandToken ||
      k === SyntaxKind.CaretToken;
    return (
      op &&
      part(n.left) &&
      part(n.right) &&
      (kindlessSource(n.left, depth + 1) || kindlessSource(n.right, depth + 1))
    );
  }
  if (
    isPrefixUnaryExpression(n) &&
    (n.operator === SyntaxKind.MinusToken || n.operator === SyntaxKind.TildeToken)
  ) {
    return kindlessSource(n.operand, depth + 1);
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      isSourceFile(d.parent.parent.parent) &&
      writtenTypeText(d, sourceFile) === undefined &&
      d.initializer !== undefined &&
      writtenBitTree(d.initializer)
    );
  }
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every((e) => part(e)) && carried.some((e) => kindlessSource(e, depth + 1));
  }
  if (isCallExpression(n) && isIdentifier(n.expression)) {
    const f = functionNamed(sourceFile, n.expression.text);
    if (f?.body === undefined) return false;
    const generic = genericArgument(f, n, sourceFile);
    if (generic !== undefined) return generic !== null && inferredInteger(generic, depth + 1);
    if (writtenResultText(f, sourceFile) !== undefined) return false;
    const returns: ReturnStatement[] = [];
    const walk = (x: Node): void => {
      if (isReturnStatement(x)) returns.push(x);
      else if (!isFunctionLike(x)) x.forEachChild(walk);
    };
    f.body.forEachChild(walk);
    return (
      returns.length > 0 &&
      returns.every((r) => r.expression !== undefined && inferredInteger(r.expression, depth + 1))
    );
  }
  return false;
}

function inferredInteger(node: Expression, depth: number): boolean {
  const n = skipParenNodes(node);
  if (depth > 16) return false;
  if (writtenBitTree(n) || kindlessSource(n, depth + 1)) return true;
  const part = (e: Expression) => writtenNumber(e) !== undefined || inferredInteger(e, depth + 1);
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every(part) && carried.some((e) => inferredInteger(e, depth + 1));
  }
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return inferredInteger(n.left, depth + 1);
    }
    const op =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.PercentToken ||
      k === SyntaxKind.BarToken ||
      k === SyntaxKind.AmpersandToken ||
      k === SyntaxKind.CaretToken;
    return op && part(n.left) && part(n.right) && (!constantTree(n.left) || !constantTree(n.right));
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      writtenTypeText(d, n.getSourceFile()) === undefined &&
      d.initializer !== undefined &&
      inferredInteger(d.initializer, depth + 1)
    );
  }
  return false;
}
