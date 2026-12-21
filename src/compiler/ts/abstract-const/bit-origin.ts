// Why: the refusal of a `/` over an integer that has no declared type says what makes the integer
// (issue 1300). A bit operator makes it in `let a = (-7 | 0)`. Inference makes it in
// `let a = ii` and `let n = xs.length`, which have no bit operator to name.
import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  SignatureDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { functionNamed } from './callee-at.js';
import { declarationOf } from './declaration-of.js';
import { returnsOf, skipParenNodes, writtenBitTree, writtenNumber } from './written-syntax.js';

const BIT_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.CaretToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

const SHIFTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

const ARITHMETIC: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.PercentToken,
]);

type NoWrittenResult = (fn: SignatureDeclaration, sourceFile: SourceFile) => boolean;

function integerByBitOperator(
  node: Expression,
  noWrittenResult: NoWrittenResult,
  depth = 0,
): boolean {
  const n = skipParenNodes(node);
  if (depth > 16) return false;
  if (writtenBitTree(n)) return true;
  if (isPrefixUnaryExpression(n)) {
    return (
      n.operator === SyntaxKind.TildeToken ||
      (n.operator === SyntaxKind.MinusToken &&
        integerByBitOperator(n.operand, noWrittenResult, depth + 1))
    );
  }
  const bit = (e: Expression): boolean => integerByBitOperator(e, noWrittenResult, depth + 1);
  const part = (e: Expression): boolean => writtenNumber(e) !== undefined || bit(e);
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (SHIFTS.has(k)) return part(n.left);
    if (BIT_OPERATORS.has(k)) return part(n.left) && part(n.right);
    return ARITHMETIC.has(k) && part(n.left) && part(n.right) && (bit(n.left) || bit(n.right));
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      d.initializer !== undefined &&
      integerByBitOperator(d.initializer, noWrittenResult, depth + 1)
    );
  }
  if (isCallExpression(n) && isIdentifier(n.expression)) {
    const fn = functionNamed(n.getSourceFile(), n.expression.text);
    return (
      fn?.body !== undefined &&
      noWrittenResult(fn, n.getSourceFile()) &&
      returnsOf(fn.body).some((e) => integerByBitOperator(e, noWrittenResult, depth + 1))
    );
  }
  return false;
}

export function divisionOrigin(
  division: { readonly node: BinaryExpression; readonly subject: string },
  noWrittenResult: NoWrittenResult,
): string {
  const flat = (e: Expression): string => skipParenNodes(e).getText().replace(/\s+/g, ' ');
  const operands = [division.node.left, division.node.right];
  const named = operands.filter((e) => flat(e) === division.subject);
  const bit = (named.length > 0 ? named : operands).some((e) =>
    integerByBitOperator(e, noWrittenResult),
  );
  return bit ? 'by its bit operator' : 'by inference';
}
