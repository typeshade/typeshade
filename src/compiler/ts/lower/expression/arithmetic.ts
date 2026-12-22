import type { Expression, SourceFile } from 'typescript/ast';
import { isParenthesizedExpression } from 'typescript/ast/is';
import type { BinOp, Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { isF64, isVec64 } from '../../../../core/ir/types.js';
import { noteWrittenDivision, twoReadingsOf } from '../../abstract-const.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import {
  foldKindless,
  isKindlessBitwise,
  isKindlessModuleConst,
  markKindlessLeaf,
  noteKindlessDivision,
  readingsOf,
  retargetIntLitCtx,
} from '../../lit-coerce.js';
import { broadcastResultType, f64WidenResultType } from '../../numeric.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { floatQuotient, integerQuotientIn, quotientPeerEdit } from '../integer-quotient.js';
import type { QuotientSite } from '../integer-quotient.js';
import { matVecMul } from '../index-select.js';
import { refuseOperatorKind } from '../operator-kinds.js';
import { pushDiag } from '../push-diag.js';
import { refuseNumericMismatch } from '../refuse-numeric-mismatch.js';
import { operandText, writtenBinaryOf, type BinaryParts } from './binary-parts.js';
import { foldKindlessOrRefuse, type KindlessDivision } from './kindless-division.js';
import { moduleZeroDivision } from './module-zero-division.js';
import { operandOrigin } from './operand-origin.js';
import { intElem } from './operand-shapes.js';
import { pair, writtenIntegerOperand } from './operand-reads.js';
import { isValueSensitive } from './operators.js';
import { refuseTwoReadingOperand } from './two-reading-operand.js';
import { refuseKeyOperands } from './key-operands.js';
import { refuseOptionalOperand } from '../optional-values/equality.js';
import { isLiteralOne } from '../../abstract-const/literal-one.js';

export interface ArithmeticSite {
  readonly sourceFile: SourceFile;
  readonly scope: LoweringScope;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly contextual: ShaderType | undefined;
  readonly quotient: QuotientSite | undefined;
}

export function lowerArithmeticOf(
  parts: BinaryParts,
  arith: BinOp,
  left: Expr,
  right: Expr,
  at: ArithmeticSite,
): Expr | undefined {
  const { sourceFile, scope, diagnostics, contextual, quotient } = at;
  const written = quotient?.node;
  const zero = moduleZeroDivision(arith, left, right, parts, {
    sourceFile,
    scope,
    diagnostics,
    contextual,
  });
  if (zero !== undefined) return zero.value;
  const leaf = (e: Expr): Expr => {
    if (e.op !== 'constref' || !isKindlessModuleConst(sourceFile, e.name)) return e;
    const v = scope.resolveIr(e.name)?.constValue;
    return typeof v === 'number' ? markKindlessLeaf({ op: 'lit', type: e.type, value: v }) : e;
  };
  const [la, ra] = arith === '/' ? [leaf(left), leaf(right)] : [left, right];
  if (
    written !== undefined &&
    (isKindlessBitwise(la) || isKindlessBitwise(ra)) &&
    (isKindlessBitwise(la) || writtenIntegerOperand(written.left)) &&
    (isKindlessBitwise(ra) || writtenIntegerOperand(written.right))
  ) {
    const type = isKindlessBitwise(la) ? la.type : ra.type;
    const tree: Expr = { op: 'binop', type, bop: arith, a: la, b: ra };
    if (arith === '/') {
      noteKindlessDivision(tree, {
        node: written,
        sourceFile,
        left: isKindlessBitwise(la),
        right: isKindlessBitwise(ra),
      } satisfies KindlessDivision);
    }
    if (foldKindless(tree) !== undefined) {
      return foldKindlessOrRefuse(tree, written, sourceFile, diagnostics);
    }
  }
  if (arith === '*') {
    const mixed = matVecMul(left, right);
    if (mixed) return mixed;
  }
  let refusedQuotient: Expr | undefined;
  if (arith === '/' && quotient !== undefined) {
    const { node } = quotient;
    const resolve = (n: string) => scope.resolveIr(n);
    const origin = (e: Expr, n: Expression) => operandOrigin(e, n, scope, sourceFile);
    const [lo, ro] = [origin(left, node.left), origin(right, node.right)];
    if (lo !== 'typed' && ro !== 'typed' && (lo === 'kindless' || ro === 'kindless')) {
      const text = (n: Expression): string => {
        const inner = isParenthesizedExpression(n) ? n.expression : n;
        return inner.getText(sourceFile).replace(/\s+/g, ' ');
      };
      const shown = (n: Expression, origin: string): string =>
        origin === 'kindless'
          ? twoReadingsOf(n) !== undefined ||
            readingsOf((n === node.left ? left : right)!, resolve) !== undefined
            ? `f32(i32(${text(n)}))`
            : `f32(${text(n)})`
          : n.getText(sourceFile).replace(/\s+/g, ' ');
      const subject = text(lo === 'kindless' ? node.left : node.right);
      const edit = `${shown(node.left, lo)} / ${shown(node.right, ro)}`;
      const peerEdit = quotientPeerEdit(quotient, [lo, ro], text);
      const subjects = [node.left, node.right]
        .filter((_, i) => [lo, ro][i] === 'kindless')
        .map(text);
      noteWrittenDivision(
        node,
        sourceFile,
        subject,
        edit,
        'float',
        peerEdit,
        subjects,
        [node.left, node.right].some((n) => twoReadingsOf(n) !== undefined),
      );
      const [l, r] = [left, right];
      const integerAt = (target: ShaderType, declared = true): Expr | undefined =>
        integerQuotientIn(
          (t) => [retargetIntLitCtx(l, node.left, t), retargetIntLitCtx(r, node.right, t)],
          target,
          declared,
          quotient,
        );
      refusedQuotient =
        contextual !== undefined && intElem(contextual) !== undefined
          ? integerAt(contextual)
          : floatQuotient(l, r, integerAt, quotient);
    }
  }
  if (refusedQuotient !== undefined) return refusedQuotient;
  if (typeKey(left.type) !== typeKey(right.type)) {
    const broadcast = broadcastResultType(left.type, right.type, arith);
    if (broadcast) {
      if (refuseOperatorKind(arith, broadcast, parts.site, sourceFile, diagnostics))
        return undefined;
      return { op: 'binop', type: broadcast, bop: arith, a: left, b: right };
    }
    const widened = f64WidenResultType(left.type, right.type, arith);
    if (widened) return { op: 'binop', type: widened, bop: arith, a: left, b: right };
    refuseNumericMismatch(parts.operatorText, left, right, parts, sourceFile, diagnostics);
    return undefined;
  }
  if (refuseOperatorKind(arith, left.type, parts.site, sourceFile, diagnostics)) return undefined;
  if (left.type.kind === 'mat' && (arith === '/' || arith === '%')) {
    pushDiag(
      diagnostics,
      sourceFile,
      parts.site,
      `Cannot ${arith} ${authorTypeText(left.type)}: a matrix has + - and * on both targets and no ` +
        `${arith}. Divide the columns, or multiply by the inverse you computed.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (
    arith === '*' &&
    left.type.kind === 'mat' &&
    right.type.kind === 'mat' &&
    left.type.cols !== right.type.rows
  ) {
    const meets =
      typeKey(left.type) === typeKey(right.type)
        ? ` transpose(${operandText(parts.right, sourceFile)}) turns this pair into one that meets.`
        : '';
    pushDiag(
      diagnostics,
      sourceFile,
      parts.site,
      `Type mismatch: cannot * ${authorTypeText(left.type)} and ${authorTypeText(right.type)}. WGSL's ` +
        `matrix product is matKxR * matCxK -> matCxR: the left operand's ` +
        `${String(left.type.cols)} columns must meet the right operand's ` +
        `${String(right.type.rows)} rows.${meets}`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (arith === '%' && (isF64(left.type) || isVec64(left.type))) {
    pushDiag(
      diagnostics,
      sourceFile,
      parts.site,
      `Cannot % ${authorTypeText(left.type)}: the emulated double has no remainder — the fp64 ` +
        `pass has a df64 body for + - * / and the comparisons only. Narrow first, e.g. ` +
        `${isF64(left.type) ? 'f32(x) % f32(y)' : `vec${(left.type as { n: number }).n}(v) % vec${(left.type as { n: number }).n}(w)`}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const sum: Expr = { op: 'binop', type: left.type, bop: arith, a: left, b: right };
  return sum;
}

export function lowerArithmeticCase(
  parts: BinaryParts,
  arith: BinOp,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const written = writtenBinaryOf(parts);
  const quotient = written === undefined ? undefined : { node: written, sourceFile, diagnostics };
  const said = { sourceFile, diagnostics };
  if (
    isValueSensitive(parts.operator) &&
    refuseTwoReadingOperand(parts, left, right, said, quotient, scope)
  )
    return undefined;
  if (refuseOptionalOperand(parts, left, right, sourceFile, diagnostics)) return undefined;
  if (refuseKeyOperands(parts, left.type, right.type, sourceFile, diagnostics)) return undefined;
  const keepsF32 =
    scope.preservesConstantF32() && typeKey(left.type) === 'f32' && typeKey(right.type) === 'f32';
  const [a, b] =
    keepsF32 || isLiteralOne(parts.right)
      ? [left, right]
      : pair(left, right, parts.left, parts.right);
  return lowerArithmeticOf(parts, arith, a, b, {
    sourceFile,
    scope,
    diagnostics,
    contextual: undefined,
    quotient,
  });
}
