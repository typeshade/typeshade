import ts from 'typescript';
import { namespaceMemberCallee } from '../file-function.js';
import { isIntegerWritten } from '../integer-written.js';
import { calleeAt } from './callee-at.js';
import { carriedParts } from './carried-parts.js';
import { declarationOf } from './declaration-of.js';
import { writtenResultText, writtenTypeText } from './written-syntax.js';

const FLOAT_TYPE = /^(f16|f32|f64|vec[234][fh]|vec[234]<f(16|32)>|mat[234](x[234])?[fh])$/;
const ARITHMETIC = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
]);

export function floatValued(e: ts.Expression, depth = 0): boolean {
  if (depth > 8 || e.pos < 0) return false;
  const next = (x: ts.Expression): boolean => floatValued(x, depth + 1);
  if (ts.isParenthesizedExpression(e)) return next(e.expression);
  if (ts.isNumericLiteral(e)) return !isIntegerWritten(e);
  if (ts.isPrefixUnaryExpression(e)) {
    return (
      (e.operator === ts.SyntaxKind.MinusToken || e.operator === ts.SyntaxKind.PlusToken) &&
      next(e.operand)
    );
  }
  if (ts.isBinaryExpression(e)) {
    return ARITHMETIC.has(e.operatorToken.kind) && (next(e.left) || next(e.right));
  }
  if (ts.isConditionalExpression(e)) return next(e.whenTrue) && next(e.whenFalse);
  if (ts.isIdentifier(e)) {
    const d = declarationOf(e.text, e);
    if (d === undefined) return false;
    const written = writtenTypeText(d, e.getSourceFile());
    if (written !== undefined) return FLOAT_TYPE.test(written.replace(/\s+/g, ''));
    return (
      ts.isVariableDeclaration(d) &&
      (d.parent.flags & ts.NodeFlags.Const) !== 0 &&
      d.initializer !== undefined &&
      next(d.initializer)
    );
  }
  if (!ts.isCallExpression(e)) return false;
  const ofNamespace = namespaceMemberCallee(e.expression);
  if (ofNamespace === undefined && !ts.isIdentifier(e.expression)) return false;
  const name = e.expression.getText();
  const fn = ofNamespace ?? calleeAt(name, e);
  if (fn === undefined) {
    return FLOAT_TYPE.test(name) || (carriedParts(e)?.some(next) ?? false);
  }
  const result = writtenResultText(fn, e.getSourceFile());
  return result !== undefined && FLOAT_TYPE.test(result.replace(/\s+/g, ''));
}

export function floatStored(
  stores: readonly { readonly d: ts.Node; readonly exprs: readonly ts.Expression[] }[],
): ReadonlySet<ts.Node> {
  const out = new Set<ts.Node>();
  for (const { d, exprs } of stores) {
    if (exprs.length > 0 && exprs.every((e) => floatValued(e))) out.add(d);
  }
  return out;
}
