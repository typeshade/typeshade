import { inferredOfExpr, noteStoredType } from '../../use-inference.js';
import {
  abstractLiteralOf,
  markCarriedRead,
  noteAbstractDivision,
  noteWrittenDivision,
  declarationWithType,
  declaredWithoutType,
  provenTyped,
  refuseTwoReadings,
  twoReadingsOf,
} from '../../abstract-const.js';
import { kindlessSource } from '../../abstract-const/kindless-source.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { takesIntLiteral, writesFloatLiteral } from '../written-type.js';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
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
import { lowerBeside, readsCounterAs } from '../counter-reading.js';
import { floatBeside } from '../expression/beside-counter.js';
import { matVecMul } from '../index-select.js';
import { TS_CODES } from '../../codes.js';
import { untypedIntegerAt } from '../../untyped-integer.js';
import { pushDiag } from '../push-diag.js';
import { lowerLValue } from './lvalue.js';
import { carriedOf } from '../../inferred-origin.js';
import { undecidedTarget } from './undecided-target.js';
import { lowerUnionCompound, takesUnionCompound } from '../../union/compound.js';

function isNegatedIntegerLiteral(node: Expression): boolean {
  let inner = node;
  let negated = false;
  while (
    isParenthesizedExpression(inner) ||
    (isPrefixUnaryExpression(inner) && inner.operator === SyntaxKind.MinusToken)
  ) {
    negated ||= !isParenthesizedExpression(inner);
    inner = isParenthesizedExpression(inner) ? inner.expression : inner.operand;
  }
  return negated && isNumericLiteral(inner) && !writesFloatLiteral(node);
}

export function assignOp(kind: SyntaxKind): BinOp | undefined {
  switch (kind) {
    case SyntaxKind.PlusEqualsToken:
      return '+';
    case SyntaxKind.MinusEqualsToken:
      return '-';
    case SyntaxKind.AsteriskEqualsToken:
      return '*';
    case SyntaxKind.SlashEqualsToken:
      return '/';
    case SyntaxKind.PercentEqualsToken:
      return '%';
    default:
      return undefined;
  }
}

export function lowerAssignOp(
  left: Expression,
  bop: BinOp,
  right: Expression,
  sourceFile: SourceFile,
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
  left: Expression,
  bop: BinOp,
  right: Expression,
  sourceFile: SourceFile,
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
    const operator = isBinaryExpression(left.parent) ? left.parent.operatorToken : left.parent;
    return lowerUnionCompound(
      left.parent as Expression,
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
  const place =
    undecidedTarget(left, scope, target) === undefined ? floatBeside(bop, target.type) : undefined;
  const readsAsFloat = readsCounterAs(place, right, scope);
  let value = lowerBeside(right, place, sourceFile, scope, diagnostics);
  if (!value) return undefined;
  if (!isOptional(target.type) && refuseOptionalUse(value, right, sourceFile, diagnostics))
    return undefined;
  if (!readsAsFloat && target.op === 'varref' && ['+', '-', '*'].includes(bop)) {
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
  const quotient = bop === '/' && !readsAsFloat && isBinaryExpression(left.parent);
  if (quotient && target.op === 'varref') {
    const inner = isParenthesizedExpression(left) ? left.expression : left;
    const untyped =
      isIdentifier(inner) &&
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
  if (quotient) {
    const inner = isParenthesizedExpression(left) ? left.expression : left;
    if (isIdentifier(inner)) {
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
  if (provenTyped(left)) value = untypedIntegerAt(value, right, target.type);
  noteStoredType(undecidedTarget(left, scope, target), value, value.type);
  if (bop === '*' && isProductByMatrix(target.type, value.type)) {
    const product = matVecMul(target, value);
    if (product === undefined || typeKey(product.type) !== typeKey(target.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        productMismatch(target.type, value.type, product?.type),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  } else if (typeKey(target.type) !== typeKey(value.type) && !scalesMatrix(bop, target, value)) {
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

const scalesMatrix = (bop: BinOp, target: Expr, value: Expr): boolean =>
  bop === '*' && value.type.kind === 'scalar' && matVecMul(target, value) !== undefined;

type ProductTarget = Extract<ShaderType, { kind: 'vec' | 'mat' }>;

const isProductByMatrix = (target: ShaderType, value: ShaderType): target is ProductTarget =>
  (target.kind === 'vec' || (target.kind === 'mat' && target.elem === 'f32')) &&
  value.kind === 'mat' &&
  target.elem === value.elem;

function productMismatch(target: ProductTarget, value: ShaderType, product?: ShaderType): string {
  const left = authorTypeText(target);
  const mat = authorTypeText(value);
  const size = target.kind === 'vec' ? target.n : target.cols;
  const square = authorTypeText({ kind: 'mat', cols: size, rows: size, elem: 'f32' });
  return (
    `Type mismatch: cannot *= ${left} and ${mat}. ` +
    (product === undefined ? '' : `The product ${left} * ${mat} is ${authorTypeText(product)}. `) +
    `*= on a ${left} takes a ${square}.`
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
