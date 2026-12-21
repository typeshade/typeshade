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
import { pair } from '../lower/expression/operand-reads.js';
import { ONE } from '../abstract-const/literal-one.js';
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
  left: Expression,
  bop: BinOp,
  right: Expression | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const l = scope.lower.expression(left, sourceFile, scope, diagnostics);
  if (l === undefined) return undefined;
  if (right === undefined) {
    return { op: 'binop', type: l.type, bop, a: l, b: { op: 'lit', type: l.type, value: 1 } };
  }
  const r = scope.lower.expression(right, sourceFile, scope, diagnostics);
  if (r === undefined) return undefined;
  const [a, b] = pair(l, r, left, right);
  return { op: 'binop', type: a.type, bop, a, b };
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
  const leftValue = scope.lower.expression(left, sourceFile, scope, diagnostics);
  const rightValue =
    right === undefined ? leftValue : scope.lower.expression(right, sourceFile, scope, diagnostics);
  if (leftValue === undefined || rightValue === undefined) return undefined;
  const lowered = lowerUnionBinaryOf(
    {
      site,
      operator: OPERATOR_TOKENS[bop]!,
      operatorText: operatorAt.getText(sourceFile),
      left,
      right: right ?? ONE,
      lowerCase: (out) => caseArithmetic(left, bop, right, sourceFile, scope, out),
    },
    leftValue,
    right === undefined ? { op: 'lit', type: i32T, value: 1 } : rightValue,
    sourceFile,
    scope,
    diagnostics,
  );
  const value = lowered === 'not-a-union-op' ? undefined : lowered;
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
