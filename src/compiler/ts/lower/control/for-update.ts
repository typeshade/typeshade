import { noteFoldedRead, provenTyped } from '../../abstract-const.js';
import ts from 'typescript';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { BinOp, Expr, Stmt } from '../../../../core/ir/nodes.js';
import { isVec, isVec64, type ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, dropsRecoveredUse, type LoweringScope } from '../../context.js';
import { irNameOf, readOnlyPhrase, writableRemedy, writeRules } from '../../context.js';
import { untypedIntegerAt } from '../../untyped-integer.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { forUpdateRefusal } from '../../loop-bound/step.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { pushDiag } from '../push-diag.js';
import { unknownIdentifierSentence } from '../../unknown-sentences.js';
import { lowerUnionCompound, takesUnionCompound } from '../../union/compound.js';
import { refuseStepThatDoesNotFit } from '../for-step-fit.js';
import { refuseParamWrite } from '../statement/writable.js';
import { finishAccessorWrite, lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';

function forUpdateOp(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.PlusEqualsToken:
      return '+';
    case ts.SyntaxKind.MinusEqualsToken:
      return '-';
    case ts.SyntaxKind.AsteriskEqualsToken:
      return '*';
    case ts.SyntaxKind.SlashEqualsToken:
      return '/';
    default:
      return undefined;
  }
}

export function lowerUpdate(
  expr: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  counter?: string,
): Stmt | undefined {
  const refuse = (): undefined => {
    if (counter === undefined) {
      pushDiag(diagnostics, sourceFile, expr, 'Unsupported update operator.', TS_CODES.UNSUPPORTED);
    } else {
      pushDiag(diagnostics, sourceFile, expr, forUpdateRefusal(counter), TS_CODES.LOOP_INDUCTION);
    }
    return undefined;
  };
  if (ts.isPrefixUnaryExpression(expr) || ts.isPostfixUnaryExpression(expr)) {
    const op = expr.operator;
    if (op !== ts.SyntaxKind.PlusPlusToken && op !== ts.SyntaxKind.MinusMinusToken) {
      return refuse();
    }
    const targetExpr = expr.operand;
    const accessor = lowerAccessorTarget(targetExpr, true, sourceFile, scope, diagnostics);
    if (accessor === undefined) return undefined;
    const viaName = ts.isIdentifier(targetExpr);
    let target: Expr | undefined;
    if (accessor !== 'not-an-accessor') {
      target = accessor.read;
    } else if (viaName && ts.isIdentifier(targetExpr)) {
      const binding = scope.resolve(targetExpr.text);
      if (!binding && scope.declarationRefused(targetExpr.text)) return undefined;
      if (!binding) {
        if (!unknownNameAlreadyReported(targetExpr, targetExpr.text, sourceFile, diagnostics)) {
          pushDiag(
            diagnostics,
            sourceFile,
            targetExpr,
            unknownIdentifierSentence(
              targetExpr,
              `Cannot assign to unknown name "${targetExpr.text}".`,
            ),
            TS_CODES.UNKNOWN_NAME,
          );
        }
        return undefined;
      }
      const rules = writeRules(binding);
      if (!rules.mutable) {
        pushDiag(
          diagnostics,
          sourceFile,
          expr,
          `Cannot assign to "${targetExpr.text}" — it is ${readOnlyPhrase(rules.kind)}.` +
            writableRemedy(rules, sourceFile),
          TS_CODES.CONST_ASSIGN,
        );
        return undefined;
      }
      if (rules.kind === 'param') {
        refuseParamWrite(expr, targetExpr.text, sourceFile, diagnostics);
        return undefined;
      }
      if (dropsRecoveredUse(sourceFile, binding)) return undefined;
      binding.capture?.byRef();
      target = withSpan(
        {
          op: binding.kind === 'param' ? 'param' : 'varref',
          type: binding.type,
          name: irNameOf(binding),
        } as Expr,
        sourceFile,
        targetExpr,
      );
    } else {
      target = scope.lower.lvalue(targetExpr, sourceFile, scope, diagnostics);
      if (target && refuseReadonlyWrite(target, targetExpr, sourceFile, scope, diagnostics)) {
        return undefined;
      }
    }
    if (!target) return undefined;
    const token = op === ts.SyntaxKind.PlusPlusToken ? '++' : '--';
    const stepOp = op === ts.SyntaxKind.PlusPlusToken ? '+' : '-';
    if (accessor === 'not-an-accessor' && takesUnionCompound(target, stepOp)) {
      return lowerUnionCompound(
        expr,
        expr,
        targetExpr,
        stepOp,
        undefined,
        target,
        sourceFile,
        scope,
        diagnostics,
      );
    }
    if (!isSteppable(target.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        expr,
        isVec(target.type) || isVec64(target.type)
          ? `Cannot apply ${token} to ${authorTypeText(target.type)}: a vector has no literal to step by. Write the addition out${stepHint(target.type)}.`
          : `Cannot apply ${token} to ${authorTypeText(target.type)}: ${token} steps a numeric scalar (f32, i32, u32, f64).`,
        TS_CODES.ASSIGN_TARGET,
      );
      return undefined;
    }
    const bop = op === ts.SyntaxKind.PlusPlusToken ? '+' : '-';
    const one: Expr = { op: 'lit', type: target.type, value: 1 };
    if (viaName || isVec64(target.type)) {
      return finishAccessorWrite(
        {
          s: 'assign',
          target,
          expr: { op: 'binop', type: target.type, bop, a: target, b: one },
        },
        accessor,
      );
    }
    return finishAccessorWrite({ s: 'assignOp', target, bop, expr: one }, accessor);
  }
  if (ts.isBinaryExpression(expr)) {
    const step = stepOf(expr);
    if (step !== undefined) {
      const bop = step.bop;
      const left = expr.left;
      if (!ts.isIdentifier(left)) return refuse();
      const binding = scope.resolve(left.text);
      if (!binding) {
        if (!unknownNameAlreadyReported(left, left.text, sourceFile, diagnostics)) {
          pushDiag(
            diagnostics,
            sourceFile,
            left,
            unknownIdentifierSentence(left, `Cannot assign to unknown name "${left.text}".`),
            TS_CODES.UNKNOWN_NAME,
          );
        }
        return undefined;
      }
      let rhs: Expr | undefined;
      if (step.sum === undefined) {
        rhs = scope.lower.expression(step.by, sourceFile, scope, diagnostics);
        if (!rhs) return undefined;
      } else {
        const sum = scope.lower.expression(step.sum, sourceFile, scope, diagnostics);
        if (!sum) return undefined;
        if (sum.op !== 'binop') return refuse();
        rhs = step.first ? sum.a : sum.b;
      }
      if (provenTyped(left)) rhs = untypedIntegerAt(rhs, step.by, binding.type);
      if (isFoldableStepType(binding.type)) {
        const folded = foldConstNumber(rhs, scope);
        if (
          refuseStepThatDoesNotFit(
            expr,
            step,
            binding.type,
            rhs,
            folded,
            scope,
            sourceFile,
            diagnostics,
          )
        ) {
          return undefined;
        }
        if (folded !== undefined) {
          rhs = { op: 'lit', type: binding.type, value: folded };
          noteFoldedRead(step.by, binding.type);
        }
      }
      const rules = writeRules(binding);
      if (rules.kind === 'param') {
        refuseParamWrite(expr, left.text, sourceFile, diagnostics);
        return undefined;
      }
      if (!rules.mutable) {
        pushDiag(
          diagnostics,
          sourceFile,
          expr,
          `Cannot assign to "${left.text}" — it is ${readOnlyPhrase(rules.kind)}.`,
          TS_CODES.CONST_ASSIGN,
        );
        return undefined;
      }
      binding.capture?.byRef();
      const target: Expr = withSpan(
        {
          op: binding.kind === 'param' ? 'param' : 'varref',
          type: binding.type,
          name: irNameOf(binding),
        } as Expr,
        sourceFile,
        left,
      );
      if (step.sum) {
        const [a, b] = step.first ? [rhs, target] : [target, rhs];
        return { s: 'assign', target, expr: { op: 'binop', type: binding.type, bop, a, b } };
      }
      return { s: 'assignOp', target, bop, expr: rhs };
    }
  }
  return refuse();
}

function stepOf(
  expr: ts.BinaryExpression,
):
  | { bop: BinOp; by: ts.Expression; sum: ts.BinaryExpression | undefined; first: boolean }
  | undefined {
  const compound = forUpdateOp(expr.operatorToken.kind);
  if (compound !== undefined) {
    return { bop: compound, by: expr.right, sum: undefined, first: false };
  }
  if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !ts.isIdentifier(expr.left)) {
    return undefined;
  }
  const name = expr.left.text;
  const bare = (e: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(e) ? bare(e.expression) : e;
  const isName = (e: ts.Expression): boolean => {
    const b = bare(e);
    return ts.isIdentifier(b) && b.text === name;
  };
  const right = bare(expr.right);
  if (!ts.isBinaryExpression(right)) return undefined;
  const kind = right.operatorToken.kind;
  if (kind === ts.SyntaxKind.PlusToken || kind === ts.SyntaxKind.MinusToken) {
    const bop = kind === ts.SyntaxKind.PlusToken ? '+' : '-';
    if (isName(right.left)) return { bop, by: right.right, sum: right, first: false };
    if (bop === '+' && isName(right.right)) {
      return { bop, by: right.left, sum: right, first: true };
    }
  }
  return undefined;
}

function isFoldableStepType(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32';
}

function stepHint(t: ShaderType): string {
  if (!isVec(t)) return '';
  const one = t.elem === 'f32' ? '1.' : t.elem === 'i32' || t.elem === 'u32' ? '1' : undefined;
  if (one === undefined) return '';
  const suffix = t.elem === 'f32' ? '' : t.elem === 'i32' ? 'i' : 'u';
  return `, e.g. v = v + vec${t.n}${suffix}(${Array.from({ length: t.n }, () => one).join(', ')})`;
}

function isSteppable(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32' || k === 'f64';
}
