import { noteFoldedRead, provenTyped } from '../../abstract-const.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { BinOp, Expr, Stmt } from '../../../../core/ir/nodes.js';
import { isVec, isVec64, type ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, dropsRecoveredUse, type LoweringScope } from '../../context.js';
import { irNameOf, readOnlyPhrase, writableRemedy, writeRules } from '../../context.js';
import { untypedIntegerAt } from '../../untyped-integer.js';
import { lowerBeside } from '../counter-reading.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { forUpdateRefusal } from '../../loop-bound/step.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { writesHeldConstant } from '../../function-constants/held-writes.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { pushDiag } from '../push-diag.js';
import { unknownIdentifierSentence } from '../../unknown-sentences.js';
import { lowerUnionCompound, takesUnionCompound } from '../../union/compound.js';
import { refuseStepThatDoesNotFit } from '../for-step-fit.js';
import { refuseParamWrite } from '../statement/writable.js';
import { finishAccessorWrite, lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';

function forUpdateOp(kind: SyntaxKind): BinOp | undefined {
  switch (kind) {
    case SyntaxKind.PlusEqualsToken:
      return '+';
    case SyntaxKind.MinusEqualsToken:
      return '-';
    case SyntaxKind.AsteriskEqualsToken:
      return '*';
    case SyntaxKind.SlashEqualsToken:
      return '/';
    default:
      return undefined;
  }
}

export function lowerUpdate(
  expr: Expression,
  sourceFile: SourceFile,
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
  if (isPrefixUnaryExpression(expr) || isPostfixUnaryExpression(expr)) {
    const op = expr.operator;
    if (op !== SyntaxKind.PlusPlusToken && op !== SyntaxKind.MinusMinusToken) {
      return refuse();
    }
    const targetExpr = expr.operand;
    const accessor = lowerAccessorTarget(targetExpr, true, sourceFile, scope, diagnostics);
    if (accessor === undefined) return undefined;
    const viaName = isIdentifier(targetExpr);
    let target: Expr | undefined;
    if (accessor !== 'not-an-accessor') {
      target = accessor.read;
    } else if (viaName && isIdentifier(targetExpr)) {
      const binding = scope.resolve(targetExpr.text);
      if (!binding && scope.declarationRefused(targetExpr.text)) return undefined;
      if (!binding) {
        if (
          !writesHeldConstant(targetExpr, sourceFile, diagnostics) &&
          !unknownNameAlreadyReported(targetExpr, targetExpr.text, sourceFile, diagnostics)
        ) {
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
    const token = op === SyntaxKind.PlusPlusToken ? '++' : '--';
    const stepOp = op === SyntaxKind.PlusPlusToken ? '+' : '-';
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
    const bop = op === SyntaxKind.PlusPlusToken ? '+' : '-';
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
  if (isBinaryExpression(expr)) {
    const step = stepOf(expr);
    if (step !== undefined) {
      const bop = step.bop;
      const left = expr.left;
      if (!isIdentifier(left)) return refuse();
      const binding = scope.resolve(left.text);
      if (!binding) {
        if (
          !writesHeldConstant(left, sourceFile, diagnostics) &&
          !unknownNameAlreadyReported(left, left.text, sourceFile, diagnostics)
        ) {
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
        const decided = binding.inferred === undefined || binding.inferred.type !== undefined;
        const place = decided ? binding.type : undefined;
        rhs = lowerBeside(step.by, place, sourceFile, scope, diagnostics);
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
  expr: BinaryExpression,
): { bop: BinOp; by: Expression; sum: BinaryExpression | undefined; first: boolean } | undefined {
  const compound = forUpdateOp(expr.operatorToken.kind);
  if (compound !== undefined) {
    return { bop: compound, by: expr.right, sum: undefined, first: false };
  }
  if (expr.operatorToken.kind !== SyntaxKind.EqualsToken || !isIdentifier(expr.left)) {
    return undefined;
  }
  const name = expr.left.text;
  const bare = (e: Expression): Expression =>
    isParenthesizedExpression(e) ? bare(e.expression) : e;
  const isName = (e: Expression): boolean => {
    const b = bare(e);
    return isIdentifier(b) && b.text === name;
  };
  const right = bare(expr.right);
  if (!isBinaryExpression(right)) return undefined;
  const kind = right.operatorToken.kind;
  if (kind === SyntaxKind.PlusToken || kind === SyntaxKind.MinusToken) {
    const bop = kind === SyntaxKind.PlusToken ? '+' : '-';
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
  if (!isVec(t) && !isVec64(t)) return '';
  if (isVec(t) && t.elem === 'bool') return '';
  const one = isVec64(t) || t.elem === 'f32' ? '1.' : '1';
  return `, e.g. v = v + ${authorTypeText(t)}(${Array.from({ length: t.n }, () => one).join(', ')})`;
}

function isSteppable(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32' || k === 'f64';
}
