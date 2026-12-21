import ts from 'typescript';
import { carriedParts, genericArgument } from './carried-parts.js';
import { functionNamed } from './callee-at.js';
import { declarationOf } from './declaration-of.js';
import {
  constantTree,
  isShift,
  skipParenNodes,
  writtenBitTree,
  writtenNumber,
  writtenResultText,
  writtenTypeText,
} from './written-syntax.js';

export function kindlessSource(node: ts.Expression, depth = 0): boolean {
  const n = skipParenNodes(node);
  const sourceFile = n.getSourceFile();
  if (depth > 16) return false;
  const part = (e: ts.Expression) =>
    writtenNumber(e) !== undefined || writtenBitTree(e) || inferredInteger(e, depth + 1);
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return kindlessSource(n.left, depth + 1);
    }
    const op =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.BarToken ||
      k === ts.SyntaxKind.AmpersandToken ||
      k === ts.SyntaxKind.CaretToken;
    return (
      op &&
      part(n.left) &&
      part(n.right) &&
      (kindlessSource(n.left, depth + 1) || kindlessSource(n.right, depth + 1))
    );
  }
  if (
    ts.isPrefixUnaryExpression(n) &&
    (n.operator === ts.SyntaxKind.MinusToken || n.operator === ts.SyntaxKind.TildeToken)
  ) {
    return kindlessSource(n.operand, depth + 1);
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      ts.isVariableDeclaration(d) &&
      ts.isSourceFile(d.parent.parent.parent) &&
      writtenTypeText(d, sourceFile) === undefined &&
      d.initializer !== undefined &&
      writtenBitTree(d.initializer)
    );
  }
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every((e) => part(e)) && carried.some((e) => kindlessSource(e, depth + 1));
  }
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
    const f = functionNamed(sourceFile, n.expression.text);
    if (f?.body === undefined) return false;
    const generic = genericArgument(f, n, sourceFile);
    if (generic !== undefined) return generic !== null && inferredInteger(generic, depth + 1);
    if (writtenResultText(f, sourceFile) !== undefined) return false;
    const returns: ts.ReturnStatement[] = [];
    const walk = (x: ts.Node): void => {
      if (ts.isReturnStatement(x)) returns.push(x);
      else if (!ts.isFunctionLike(x)) ts.forEachChild(x, walk);
    };
    ts.forEachChild(f.body, walk);
    return (
      returns.length > 0 &&
      returns.every((r) => r.expression !== undefined && inferredInteger(r.expression, depth + 1))
    );
  }
  return false;
}

function inferredInteger(node: ts.Expression, depth: number): boolean {
  const n = skipParenNodes(node);
  if (depth > 16) return false;
  if (writtenBitTree(n) || kindlessSource(n, depth + 1)) return true;
  const part = (e: ts.Expression) =>
    writtenNumber(e) !== undefined || inferredInteger(e, depth + 1);
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every(part) && carried.some((e) => inferredInteger(e, depth + 1));
  }
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return inferredInteger(n.left, depth + 1);
    }
    const op =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.PercentToken ||
      k === ts.SyntaxKind.BarToken ||
      k === ts.SyntaxKind.AmpersandToken ||
      k === ts.SyntaxKind.CaretToken;
    return op && part(n.left) && part(n.right) && (!constantTree(n.left) || !constantTree(n.right));
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      ts.isVariableDeclaration(d) &&
      writtenTypeText(d, n.getSourceFile()) === undefined &&
      d.initializer !== undefined &&
      inferredInteger(d.initializer, depth + 1)
    );
  }
  return false;
}
