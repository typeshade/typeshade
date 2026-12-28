import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isIntegerWritten } from '../integer-written.js';
import { calleeAt } from './callee-at.js';
import { carriedParts } from './carried-parts.js';
import { declarationOf } from './declaration-of.js';
import { writtenResultText, writtenTypeText } from './written-syntax.js';
import { callsConstructor } from './constructor-callee.js';

const FLOAT_TYPE = /^(f16|f32|f64|vec[234][fh]|vec[234]<f(16|32)>|mat[234](x[234])?[fh])$/;
const ARITHMETIC = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

export function floatValued(e: Expression, depth = 0): boolean {
  if (depth > 8 || e.pos < 0) return false;
  const next = (x: Expression): boolean => floatValued(x, depth + 1);
  if (isParenthesizedExpression(e)) return next(e.expression);
  if (isNumericLiteral(e)) return !isIntegerWritten(e);
  if (isPrefixUnaryExpression(e)) {
    return (
      (e.operator === SyntaxKind.MinusToken || e.operator === SyntaxKind.PlusToken) &&
      next(e.operand)
    );
  }
  if (isBinaryExpression(e)) {
    return ARITHMETIC.has(e.operatorToken.kind) && (next(e.left) || next(e.right));
  }
  if (isConditionalExpression(e)) return next(e.whenTrue) && next(e.whenFalse);
  if (isIdentifier(e)) {
    const d = declarationOf(e.text, e);
    if (d === undefined) return false;
    const written = writtenTypeText(d, e.getSourceFile());
    if (written !== undefined) return FLOAT_TYPE.test(written.replace(/\s+/g, ''));
    return (
      isVariableDeclaration(d) &&
      (d.parent.flags & NodeFlags.Const) !== 0 &&
      d.initializer !== undefined &&
      next(d.initializer)
    );
  }
  if (!isCallExpression(e) || !isIdentifier(e.expression)) return false;
  const name = e.expression.text;
  const fn = calleeAt(name, e);
  if (fn === undefined) {
    return callsConstructor(e, FLOAT_TYPE) || (carriedParts(e)?.some(next) ?? false);
  }
  const result = writtenResultText(fn, e.getSourceFile());
  return result !== undefined && FLOAT_TYPE.test(result.replace(/\s+/g, ''));
}

export function floatStored(
  stores: readonly { readonly d: Node; readonly exprs: readonly Expression[] }[],
): ReadonlySet<Node> {
  const out = new Set<Node>();
  for (const { d, exprs } of stores) {
    if (exprs.length > 0 && exprs.every((e) => floatValued(e))) out.add(d);
  }
  return out;
}
