// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import type { BinOp, Expr, Stmt } from '../../../core/ir/nodes.js';
import { i32T, typeKey } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { authorTypeText } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { numericMismatch } from '../numeric.js';
import { pushDiag } from '../lower/push-diag.js';
import { ONE, isLiteralOne } from '../abstract-const/literal-one.js';
import { literalPeerType } from '../numeric.js';
import type { BinaryParts } from '../lower/expression/binary-parts.js';
import { lowerArithmeticCase } from '../lower/expression/arithmetic.js';
import { unionOf } from './coerce.js';
import { isUnion } from './registry.js';
import { lowerUnionBinaryOf } from './binary.js';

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

export const takesUnionCompound = (target: Expr, bop: BinOp): boolean =>
  isUnion(target.type) && OPERATOR_TOKENS[bop] !== undefined;

function caseArithmetic(
  parts: BinaryParts,
  bop: BinOp,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const l = scope.lower.expression(parts.left, sourceFile, scope, diagnostics);
  if (l === undefined) return undefined;
  const r = isLiteralOne(parts.right)
    ? { op: 'lit' as const, type: literalPeerType(l.type), value: 1 }
    : scope.lower.expression(parts.right, sourceFile, scope, diagnostics);
  if (r === undefined) return undefined;
  return lowerArithmeticCase(parts, bop, l, r, sourceFile, scope, diagnostics);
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
  const parts: BinaryParts = {
    site,
    operator: OPERATOR_TOKENS[bop]!,
    operatorText: operatorAt.getText(sourceFile),
    left,
    right: right ?? ONE,
  };
  const leftValue = scope.lower.expression(left, sourceFile, scope, diagnostics);
  const rightValue =
    right === undefined
      ? { op: 'lit' as const, type: i32T, value: 1 }
      : scope.lower.expression(right, sourceFile, scope, diagnostics);
  if (leftValue === undefined || rightValue === undefined) return undefined;
  const value =
    isUnion(leftValue.type) || isUnion(rightValue.type)
      ? lowerUnionBinaryOf(
          { ...parts, lowerCase: (out) => caseArithmetic(parts, bop, sourceFile, scope, out) },
          leftValue,
          rightValue,
          sourceFile,
          scope,
          diagnostics,
        )
      : caseArithmetic(parts, bop, sourceFile, scope, diagnostics);
  if (value === 'not-a-union-op') {
    throw new Error(`a union compound "${parts.operatorText}" reached no union operator`);
  }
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
