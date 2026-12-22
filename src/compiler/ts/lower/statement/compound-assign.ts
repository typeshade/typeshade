import { inferredOfExpr, noteStoredType } from '../../use-inference.js';
import {
  abstractLiteralOf,
  markCarriedRead,
  noteAbstractDivision,
  noteWrittenDivision,
  declarationWithType,
  kindlessSource,
  declaredWithoutType,
  provenTyped,
  refuseTwoReadings,
  twoReadingsOf,
} from '../../abstract-const.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { takesIntLiteral, writesFloatLiteral } from '../written-type.js';
import ts from 'typescript';
import { statesType } from '../../written-literal.js';
import type { BinOp, Expr, Stmt } from '../../../../core/ir/nodes.js';
import { isF64, isVec, isVec64, type ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText } from '../../context.js';
import { refuseOperatorKind } from '../operator-kinds.js';
import { finishAccessorWrite, lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';
import type { AccessorTarget } from '../class-access/accessor-target.js';
import { isOptional } from '../../optional.js';
import { refuseOptionalUse } from '../optional-values.js';
import {
  broadcastResultType,
  f64WidenResultType,
  numericMismatch,
  retargetLit,
} from '../../numeric.js';
import {
  fitsTarget,
  isIntScalar,
  isKindlessBitwise,
  kindlessDeclaration,
  kindlessOrigin,
  markReadingsWith,
  readingsOf,
  retargetIntLit,
  retargetIntLitCtx,
  reportIntLitRange,
} from '../../lit-coerce.js';
import { lowerExpression } from '../expression.js';
import { matVecMul } from '../index-select.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { lowerLValue } from './lvalue.js';
import { carriedOf } from '../../inferred-origin.js';
import { undecidedTarget } from './undecided-target.js';
import { lowerUnionCompound, takesUnionCompound } from '../../union/compound.js';

function isNegatedIntegerLiteral(node: ts.Expression): boolean {
  let inner = node;
  let negated = false;
  while (
    ts.isParenthesizedExpression(inner) ||
    (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.MinusToken)
  ) {
    negated ||= !ts.isParenthesizedExpression(inner);
    inner = ts.isParenthesizedExpression(inner) ? inner.expression : inner.operand;
  }
  return negated && ts.isNumericLiteral(inner) && !writesFloatLiteral(node);
}

export function assignOp(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.PlusEqualsToken:
      return '+';
    case ts.SyntaxKind.MinusEqualsToken:
      return '-';
    case ts.SyntaxKind.AsteriskEqualsToken:
      return '*';
    case ts.SyntaxKind.SlashEqualsToken:
      return '/';
    case ts.SyntaxKind.PercentEqualsToken:
      return '%';
    default:
      return undefined;
  }
}

export function lowerAssignOp(
  left: ts.Expression,
  bop: BinOp,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const accessor = lowerAccessorTarget(left, true, sourceFile, scope, diagnostics);
  if (accessor === undefined) return undefined;
  return finishAccessorWrite(
    lowerAssignOpTo(accessor, left, bop, right, sourceFile, scope, diagnostics),
    accessor,
  );
}

function lowerAssignOpTo(
  accessor: AccessorTarget | 'not-an-accessor',
  left: ts.Expression,
  bop: BinOp,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const target =
    accessor === 'not-an-accessor'
      ? lowerLValue(left, sourceFile, scope, diagnostics, false, true)
      : accessor.read;
  if (!target) return undefined;
  if (
    accessor === 'not-an-accessor' &&
    refuseReadonlyWrite(target, left, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  if (accessor === 'not-an-accessor' && takesUnionCompound(target, bop)) {
    const operator = ts.isBinaryExpression(left.parent) ? left.parent.operatorToken : left.parent;
    return lowerUnionCompound(
      left.parent as ts.Expression,
      operator,
      left,
      bop,
      right,
      target,
      sourceFile,
      scope,
      diagnostics,
    );
  }
  let value = lowerExpression(right, sourceFile, scope, diagnostics);
  if (!value) return undefined;
  if (!isOptional(target.type) && refuseOptionalUse(value, right, sourceFile, diagnostics))
    return undefined;
  if (target.op === 'varref' && ['+', '-', '*'].includes(bop)) {
    markReadingsWith(
      scope.resolveIr(target.name),
      readingsOf(value, (n) => scope.resolveIr(n)) ?? twoReadingsOf(right),
    );
  }
  if (bop === '/' || bop === '%' || bop === '>>') {
    const resolve = (n: string) => scope.resolveIr(n);
    for (const [e, n] of [
      [target, left],
      [value, right],
    ] as const) {
      const readings = readingsOf(e, resolve) ?? twoReadingsOf(n);
      if (readings === undefined) continue;
      if (e === value && bop === '>>') continue;
      if (e === value && (typeKey(target.type) === 'i32' || typeKey(target.type) === 'f32')) {
        continue;
      }
      refuseTwoReadings(sourceFile, diagnostics, {
        node: n,
        operation: left.parent,
        operator: `${bop}=`,
        readings,
        ...(e === value && typeKey(target.type) === 'u32' ? { peer: 'u32' as const } : {}),
        target: e === target,
      });
      return undefined;
    }
  }
  if (bop === '/' && ts.isBinaryExpression(left.parent) && target.op === 'varref') {
    const inner = ts.isParenthesizedExpression(left) ? left.expression : left;
    const untyped =
      ts.isIdentifier(inner) &&
      (scope.resolve(inner.text)?.inferred !== undefined || declaredWithoutType(inner))
        ? declarationWithType(inner.text, inner, typeKey(target.type))
        : undefined;
    const declared =
      kindlessDeclaration(scope.resolveIr(target.name)) ??
      (untyped !== undefined &&
      (kindlessSource(right) ||
        kindlessOrigin(value, (n) => scope.resolveIr(n), sourceFile) === 'kindless' ||
        ((isIntScalar(value.type) || (isIntScalar(target.type) && !fixedFloatCall(value))) &&
          !provenTyped(right)))
        ? untyped
        : undefined);
    if (
      declared !== undefined &&
      !statesType(right) &&
      !(value.op === 'lit' && !Number.isInteger(value.value) && isIntScalar(target.type)) &&
      (kindlessOrigin(value, (n) => scope.resolveIr(n), sourceFile) !== 'typed' ||
        !provenTyped(right))
    ) {
      noteWrittenDivision(left.parent, sourceFile, left.getText(sourceFile), declared, 'integer');
    }
  }
  if (bop === '/' && ts.isBinaryExpression(left.parent)) {
    const inner = ts.isParenthesizedExpression(left) ? left.expression : left;
    if (ts.isIdentifier(inner)) {
      const bound = scope.resolve(inner.text);
      markCarriedRead(target, inner, carriedOf(bound?.carries, bound?.inferred));
    }
    noteAbstractDivision(
      left.parent,
      sourceFile,
      (callee) => scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
    );
  }
  if (
    value.op === 'lit' &&
    typeof value.value === 'number' &&
    isIntScalar(target.type) &&
    !statesType(right) &&
    takesIntLiteral(value, right) &&
    !fitsTarget(value.value, target.type) &&
    reportIntLitRange(value, right, target.type, sourceFile, diagnostics) !== undefined
  ) {
    return undefined;
  }
  if (isKindlessBitwise(value)) {
    if (isIntScalar(target.type)) {
      value = retargetIntLitCtx(value, right, target.type, false);
      value = reportIntLitRange(value, right, target.type, sourceFile, diagnostics) ?? value;
    }
  } else if (abstractLiteralOf(value) !== undefined && isNumericScalar(target.type)) {
    value = retargetLit(value, right, target.type);
  } else if (value.op === 'select' && isIntScalar(target.type)) {
    value = retargetIntLit(value, right, target.type);
    value = reportIntLitRange(value, right, target.type, sourceFile, diagnostics) ?? value;
  } else if (isNegatedIntegerLiteral(right) && isIntScalar(target.type)) {
    value = retargetIntLit(value, right, target.type);
    value = reportIntLitRange(value, right, target.type, sourceFile, diagnostics) ?? value;
  } else if (
    value.op === 'lit' &&
    typeof value.value === 'number' &&
    isNumericScalar(target.type) &&
    !statesType(right) &&
    (!isIntScalar(target.type) ||
      (takesIntLiteral(value, right) && fitsTarget(value.value, target.type)))
  ) {
    value = { op: 'lit', type: target.type, value: value.value };
  } else if (isVec(target.type) || isVec64(target.type) || isF64(target.type)) {
    value = retargetLit(value, right, target.type);
  }
  noteStoredType(undecidedTarget(left, scope, target), value, value.type);
  if (bop === '*' && isVecByMatrix(target.type, value.type)) {
    const product = matVecMul(target, value);
    if (product === undefined || typeKey(product.type) !== typeKey(target.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        vecMatMismatch(target.type, value.type, product?.type),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  } else if (typeKey(target.type) !== typeKey(value.type)) {
    const broadcast =
      broadcastResultType(target.type, value.type, bop) ??
      f64WidenResultType(target.type, value.type, bop);
    if (!broadcast || typeKey(broadcast) !== typeKey(target.type)) {
      const message =
        broadcast !== undefined
          ? `Type mismatch: cannot ${bop}= ${authorTypeText(target.type)} and ${authorTypeText(value.type)}. ` +
            `The result would be ${authorTypeText(broadcast)}, which does not fit the ${authorTypeText(target.type)} ` +
            `target; assign it to a vector, or reduce the vector to a scalar first.`
          : numericMismatch(`${bop}=`, target.type, value.type);
      pushDiag(diagnostics, sourceFile, right, message, TS_CODES.TYPE_MISMATCH);
      return undefined;
    }
    if (isVec64(target.type)) {
      return {
        s: 'assign',
        target,
        expr: { op: 'binop', type: target.type, bop, a: target, b: value },
      };
    }
  }
  if (refuseOperatorKind(bop, target.type, left, sourceFile, diagnostics, true)) {
    return undefined;
  }
  if (bop === '*' && target.type.kind === 'mat' && value.type.kind === 'mat') {
    if (target.type.cols !== value.type.rows) {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        `Type mismatch: cannot *= ${authorTypeText(target.type)} and ${authorTypeText(value.type)}. WGSL's ` +
          `matrix product is matKxR * matCxK -> matCxR: the target's ` +
          `${String(target.type.cols)} columns must meet the right operand's ` +
          `${String(value.type.rows)} rows, and the product must keep the target's own shape.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  if ((bop === '/' || bop === '%') && target.type.kind === 'mat') {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      `Cannot ${bop}= ${authorTypeText(target.type)}: a matrix has + - and * on both targets and no ` +
        `${bop}. Divide the columns, or multiply by the inverse you computed.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (bop === '%' && (isF64(target.type) || isVec64(target.type))) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      `Cannot %= ${authorTypeText(target.type)}: the emulated double has no remainder — the fp64 ` +
        `pass has a df64 body for + - * / and the comparisons only.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { s: 'assignOp', target, bop, expr: value };
}

type VecType = Extract<ShaderType, { kind: 'vec' }>;

const isVecByMatrix = (target: ShaderType, value: ShaderType): target is VecType =>
  target.kind === 'vec' && value.kind === 'mat' && target.elem === value.elem;

function vecMatMismatch(target: VecType, value: ShaderType, product?: ShaderType): string {
  const vec = authorTypeText(target);
  const mat = authorTypeText(value);
  const square = authorTypeText({
    kind: 'mat',
    cols: target.n,
    rows: target.n,
    elem: 'f32',
  });
  return (
    `Type mismatch: cannot *= ${vec} and ${mat}. ` +
    (product === undefined ? '' : `The product ${vec} * ${mat} is ${authorTypeText(product)}. `) +
    `*= on a ${vec} takes a ${square}.`
  );
}

function isNumericScalar(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32';
}

const FLOAT_KEYS = new Set(['f16', 'f32', 'f64']);

const fixedFloatCall = (value: Expr): boolean =>
  value.op === 'call' &&
  value.declRef !== undefined &&
  FLOAT_KEYS.has(typeKey(value.type)) &&
  inferredOfExpr(value) === undefined;
