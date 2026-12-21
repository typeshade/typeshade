// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  ExpressionStatement,
  Node,
  NumericLiteral,
  SourceFile,
} from 'typescript/ast';
import { createBinaryExpression, createToken } from 'typescript/ast/factory';
import { withSourceRange } from '../synthesized-range.js';
import { parseSourceFile } from '../program/source-file.js';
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
  | SyntaxKind.PlusToken
  | SyntaxKind.MinusToken
  | SyntaxKind.AsteriskToken
  | SyntaxKind.SlashToken
  | SyntaxKind.PercentToken;

const OPERATOR_TOKENS: Readonly<Record<string, ArithmeticToken>> = {
  '+': SyntaxKind.PlusToken,
  '-': SyntaxKind.MinusToken,
  '*': SyntaxKind.AsteriskToken,
  '/': SyntaxKind.SlashToken,
  '%': SyntaxKind.PercentToken,
};

const oneWritten = (): NumericLiteral => {
  const parsed = parseSourceFile('one.ts', '1');
  return (parsed.statements[0] as ExpressionStatement).expression as NumericLiteral;
};

export const takesUnionCompound = (target: Expr, bop: BinOp): boolean =>
  isUnion(target.type) && OPERATOR_TOKENS[bop] !== undefined;

function equivalentBinary(
  site: Node,
  operatorAt: Node,
  left: Expression,
  bop: BinOp,
  right: Expression,
): BinaryExpression {
  const token = withSourceRange(createToken(OPERATOR_TOKENS[bop]!), operatorAt);
  const binary = createBinaryExpression(left, token, right);
  return withSourceRange(binary, site);
}

export function lowerUnionCompound(
  site: Expression,
  operatorAt: Node,
  left: Expression,
  bop: BinOp,
  right: Expression | undefined,
  target: Expr,
  sourceFile: SourceFile,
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
