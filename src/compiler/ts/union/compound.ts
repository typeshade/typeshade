// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { ts } from '../api/index.js';
import type { BinOp, Expr, Stmt } from '../../../core/ir/nodes.js';
import { typeKey } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { authorTypeText } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { numericMismatch } from '../numeric.js';
import { pushDiag } from '../lower/push-diag.js';
import { unionOf } from './coerce.js';
import { isUnion } from './registry.js';

type ArithmeticToken =
  | ts.SyntaxKind.PlusToken
  | ts.SyntaxKind.MinusToken
  | ts.SyntaxKind.AsteriskToken
  | ts.SyntaxKind.SlashToken
  | ts.SyntaxKind.PercentToken;

const OPERATOR_TOKENS: Readonly<Record<string, ArithmeticToken>> = {
  '+': ts.SyntaxKind.PlusToken,
  '-': ts.SyntaxKind.MinusToken,
  '*': ts.SyntaxKind.AsteriskToken,
  '/': ts.SyntaxKind.SlashToken,
  '%': ts.SyntaxKind.PercentToken,
};

const oneWritten = (): ts.NumericLiteral => {
  const parsed = ts.createSourceFile('one.ts', '1', ts.ScriptTarget.Latest, true);
  return (parsed.statements[0] as ts.ExpressionStatement).expression as ts.NumericLiteral;
};

export const takesUnionCompound = (target: Expr, bop: BinOp): boolean =>
  isUnion(target.type) && OPERATOR_TOKENS[bop] !== undefined;

function equivalentBinary(
  site: ts.Node,
  operatorAt: ts.Node,
  left: ts.Expression,
  bop: BinOp,
  right: ts.Expression,
): ts.BinaryExpression {
  const token = ts.setTextRange(ts.factory.createToken(OPERATOR_TOKENS[bop]!), operatorAt);
  const binary = ts.factory.createBinaryExpression(left, token, right);
  return ts.setTextRange(binary, site);
}

export function lowerUnionCompound(
  site: ts.Expression,
  operatorAt: ts.Node,
  left: ts.Expression,
  bop: BinOp,
  right: ts.Expression | undefined,
  target: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const binary = equivalentBinary(site, operatorAt, left, bop, right ?? oneWritten());
  const value = scope.lower.expression(binary, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  const stored =
    typeKey(value.type) === typeKey(target.type)
      ? value
      : unionOf(target.type, value, (n) => scope.structByName(n));
  if (stored === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      site,
      `Type mismatch: cannot assign ${authorTypeText(value.type)} to ${authorTypeText(target.type)}: ` +
        numericMismatch(`${bop}=`, target.type, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { s: 'assign', target, expr: stored };
}
