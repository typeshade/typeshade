// Implements: Rule 7.4, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { noteDemand, softDemands } from '../use-inference.js';
import {
  carriedByCall,
  abstractLiteralOf,
  markCarriedRead,
  noteAbstractDivision,
  noteWrittenDivision,
  noteWrittenDivisionRead,
  twoReadingsOf,
} from '../abstract-const.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  PrefixUnaryExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionExpression,
  isIdentifier,
  isNewExpression,
  isNonNullExpression,
  isNumericLiteral,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isStringLiteralLikeNode,
  isTemplateExpression,
  isTypeAssertion,
} from 'typescript/ast/is';
import { lowerMethod, lowerWrittenFunctionValue } from '../function-values/written-function.js';
import { lowerNumericLiteral } from './expression/numeric-literal.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, i32T, u32T, isF64, isVec64 } from '../../../core/ir/types.js';
import {
  integerQuotientIn,
  floatQuotient,
  quotientPeerEdit,
  refuseHeldComparison,
} from './integer-quotient.js';
import type { QuotientSite } from './integer-quotient.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { refusedBySemantics } from '../semantic.js';
import { foldConstNumber } from '../loop-bound/fold-const.js';
import { broadcastResultType, f64WidenResultType } from '../numeric.js';
import { refuseKindlessPastTypedPeer, refuseNumericMismatch } from './refuse-numeric-mismatch.js';
import {
  foldNumericLit,
  isKindlessBitwise,
  isKindlessModuleConst,
  readingsOf,
  foldKindless,
  markKindlessLeaf,
  noteKindlessDivision,
  isIntegerQuotient,
  readKindlessExactly,
  retargetIntLitCtx,
} from '../lit-coerce.js';
import { lowerIndex, lowerSelect, matVecMul } from './index-select.js';
import { lowerArrayLiteral, refuseListSpread } from './expression-array.js';
import { lowerThis } from './class-methods/construct.js';
import { lowerCallOrArray, lowerNewOrArray } from './array-constructor/lower.js';
import { isFloatBitOperand, refuseBitwiseFloat } from './expression/bitwise-float.js';
import { lowerIdentity, lowerNegation } from './expression/sign-operator.js';
import { lowerBitwiseNot, notePeerOfBitwiseNot, waitsForPeer } from './expression/bitwise-not.js';
import { lowerShift } from './expression/shift.js';
import { refuseTwoReadingOperand } from './expression/two-reading-operand.js';
import { lowerSpecialBinary } from './expression/special-binary.js';
import { lowerObjectLiteral } from './expression-prop/object-literal.js';
import { pushDiag } from './push-diag.js';
import { withSpan } from '../span.js';
import { TS_CODES } from '../codes.js';
import { refuseOperatorKind } from './operator-kinds.js';
import { recordLoweredExpression } from '../symbols.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { narrowedIdentifier } from '../tagged/narrow.js';
import { settleUnionRead } from '../union/read.js';
import { lowerUnionBinary } from '../union/binary.js';
import { lowerUnionUnary } from '../union/unary.js';
import { lowerLogicalNot } from './expression/logical-not.js';
import { lowerTypeClaim } from './expression/type-claim.js';
import { lowerPower } from './expression/power.js';
import { keysOf } from '../key-types.js';
import { isOptional, optionalInner, presentOf } from '../optional.js';
import { withUnionTag } from '../union/coerce.js';
import {
  lowerUndefinedValue,
  convertOptional,
  optionalConditionSentence,
  refuseNonNull,
  refuseOptionalUse,
  refuseOptionalWhereInnerWanted,
} from './optional-values.js';
import { lowerOptionalEquality } from './optional-values/equality.js';
import { lowerOptionalOperand } from './optional-values/operands.js';
import { noteValueType } from './optional-values/value-types.js';
import { skipParens } from './expression/parentheses.js';
import {
  arithOperator,
  bitwiseOperator,
  logicalOperator,
  compareOperator,
  isValueSensitive,
  isEqualityOperator,
} from './expression/operators.js';
import { intElem, isWholeF32Pair } from './expression/operand-shapes.js';
import { keyLiteral, refuseKeyOperands } from './expression/key-operands.js';
import { foldKindlessOrRefuse, type KindlessDivision } from './expression/kindless-division.js';
import {
  pair,
  writtenIntegerOperand,
  bitOperandLeaf,
  integerOperand,
} from './expression/operand-reads.js';
import { moduleZeroDivision } from './expression/module-zero-division.js';
import { operandOrigin } from './expression/operand-origin.js';
import { refuseKeyMismatch } from './expression/key-operands.js';
import { lowerLiteralForContext } from './expression/literal-context.js';

export function lowerExpression(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const literal = lowerLiteralForContext(
    node,
    sourceFile,
    scope,
    diagnostics,
    contextual,
    lowerExpression,
  );
  if (literal !== 'none') return literal;
  let value = settleUnionRead(
    lowerExpressionNode(node, sourceFile, scope, diagnostics, contextual),
    node,
    contextual,
    sourceFile,
    scope,
    diagnostics,
  );
  if (value?.op === 'call')
    markCarriedRead(value, skipParens(node), carriedByCall(sourceFile, value.fn));
  if (value !== undefined) noteValueType(node, value.type);
  if (refuseOptionalWhereInnerWanted(value, node, contextual, sourceFile, diagnostics))
    return undefined;
  if (value !== undefined && refuseKeyMismatch(value, node, contextual, sourceFile, diagnostics))
    value = undefined;
  let lowered =
    value === undefined ? undefined : readonlyClassUpcast(value, contextual, scope, sourceFile);
  if (value !== undefined) recordLoweredExpression(sourceFile, node, value.type);
  const inner = optionalInner(contextual);
  if (lowered !== undefined && inner !== undefined) {
    const fitted = retargetIntLitCtx(lowered, node, inner);
    if (typeKey(fitted.type) === typeKey(inner)) lowered = presentOf(contextual!, fitted);
    else if (isOptional(lowered.type))
      lowered = convertOptional(lowered, contextual!, node, sourceFile, scope, diagnostics);
  }
  lowered = withUnionTag(lowered, contextual, scope);
  return lowered;
}

function lowerExpressionNode(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const alias = scope.chainAlias(node);
  if (alias !== undefined) return alias();
  if (isParenthesizedExpression(node))
    return lowerExpression(node.expression, sourceFile, scope, diagnostics, contextual);
  if (isIdentifier(node))
    return narrowedIdentifier(node, sourceFile, scope, diagnostics, contextual);
  const innerCtx = optionalInner(contextual) ?? contextual;
  if (node.kind === SyntaxKind.NullKeyword)
    return lowerUndefinedValue(node, contextual, sourceFile, scope, diagnostics);
  if (node.kind === SyntaxKind.ThisKeyword) return lowerThis(node, sourceFile, scope, diagnostics);
  if (isNewExpression(node)) return lowerNewOrArray(node, sourceFile, scope, diagnostics);
  if (isNumericLiteral(node)) return lowerNumericLiteral(node, sourceFile, diagnostics);
  if (node.kind === SyntaxKind.TrueKeyword) return { op: 'lit', type: boolT, value: true };
  if (node.kind === SyntaxKind.FalseKeyword) return { op: 'lit', type: boolT, value: false };
  if (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) {
    if (
      node.operator === SyntaxKind.PlusPlusToken ||
      node.operator === SyntaxKind.MinusMinusToken
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        '++/-- is a statement, not a value.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (isPrefixUnaryExpression(node))
      return lowerPrefixUnary(node, sourceFile, scope, diagnostics);
  }
  if (isObjectLiteralExpression(node))
    return lowerObjectLiteral(node, sourceFile, scope, diagnostics, innerCtx);
  if (isBinaryExpression(node))
    return lowerBinary(node, sourceFile, scope, diagnostics, contextual);
  if (isAsExpression(node) || isTypeAssertion(node)) {
    return lowerTypeClaim(node, node.type, 'as', sourceFile, scope, diagnostics, innerCtx);
  }
  if (isSatisfiesExpression(node)) {
    return lowerTypeClaim(node, node.type, 'satisfies', sourceFile, scope, diagnostics, innerCtx);
  }
  if (isNonNullExpression(node)) {
    if (refuseNonNull(node, scope, sourceFile, diagnostics)) return undefined;
    return lowerExpression(node.expression, sourceFile, scope, diagnostics, contextual);
  }
  if (isCallExpression(node)) {
    if (refusedBySemantics(node)) return undefined;
    const call = lowerCallOrArray(node, sourceFile, scope, diagnostics, innerCtx);
    return call?.op === 'call' ? withSpan(call, sourceFile, node) : call;
  }
  if (isPropertyAccessExpression(node))
    return lowerMethod(node, contextual, sourceFile, scope, diagnostics);
  if (isElementAccessExpression(node)) return lowerIndex(node, sourceFile, scope, diagnostics);
  if (isArrowFunction(node) || isFunctionExpression(node)) {
    const written = lowerWrittenFunctionValue(node, contextual, sourceFile, scope, diagnostics);
    if (written !== undefined) return written;
  }
  if (isConditionalExpression(node))
    return lowerSelect(node, sourceFile, scope, diagnostics, contextual);
  if (isArrayLiteralExpression(node)) {
    if (innerCtx?.kind === 'array') {
      return lowerArrayLiteral(node, innerCtx, sourceFile, scope, diagnostics);
    }
    if (refuseListSpread(node, sourceFile, scope, diagnostics)) return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A list takes its type from the position it is written in: declare one, as "const xs: array<T, ${node.elements.length}> = [...]" or a return type, or call array<T, ${node.elements.length}>(...) here.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (node.kind === SyntaxKind.SuperKeyword) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"super" reaches a member of the class above by its name, "super.m(...)" or "super.x"; ` +
        `as a value, or under a computed "super[k]", it names nothing to call or read.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (refusedBySemantics(node)) return undefined;
  if (isStringLiteralLikeNode(node) && keysOf(contextual) !== undefined) {
    return keyLiteral(node, contextual!, sourceFile, diagnostics);
  }
  if (isStringLiteralLikeNode(node) || isTemplateExpression(node)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A string has no GPU representation: there is nothing for it to be at run time, and no ` +
        `instruction takes one. Text that picks between cases is a key type, a union of string ` +
        `literals the GPU holds as ids, or an enum; text a human reads belongs on the host.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `Unsupported expression "${node.getText(sourceFile)}".`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}

function lowerPrefixUnary(
  node: PrefixUnaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.operator === SyntaxKind.ExclamationToken) {
    const sentence = optionalConditionSentence(node.operand, scope, sourceFile);
    if (sentence !== undefined) {
      pushDiag(diagnostics, sourceFile, node.operand, sentence, TS_CODES.TYPE_MISMATCH);
      return undefined;
    }
  }
  const operand = lowerExpression(node.operand, sourceFile, scope, diagnostics);
  if (!operand) return undefined;
  if (refuseOptionalUse(operand, node.operand, sourceFile, diagnostics)) return undefined;
  const unionOperand = lowerUnionUnary(node, operand, sourceFile, scope, diagnostics);
  if (unionOperand !== 'not-a-union-op') return unionOperand;
  if (node.operator === SyntaxKind.MinusToken)
    return lowerNegation(operand, node, sourceFile, diagnostics);
  if (node.operator === SyntaxKind.PlusToken)
    return lowerIdentity(operand, node, sourceFile, diagnostics);
  if (node.operator === SyntaxKind.TildeToken)
    return lowerBitwiseNot(operand, node, sourceFile, scope, diagnostics);
  if (node.operator === SyntaxKind.ExclamationToken)
    return lowerLogicalNot(operand, node, sourceFile, diagnostics);
  pushDiag(diagnostics, sourceFile, node, 'Unsupported unary operator.', TS_CODES.UNSUPPORTED);
  return undefined;
}

function lowerBinary(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const special = lowerSpecialBinary(node, sourceFile, scope, diagnostics, contextual);
  if (special !== 'ordinary') return special;
  const literalLeft = isStringLiteralLikeNode(skipParens(node.left));
  const literalRight = isStringLiteralLikeNode(skipParens(node.right));
  const whole = isEqualityOperator(node.operatorToken.kind);
  const operand = (side: Expression, ctx: ShaderType | undefined): Expr | undefined =>
    whole && ctx === undefined
      ? lowerOptionalOperand(side, sourceFile, scope, diagnostics)
      : lowerExpression(side, sourceFile, scope, diagnostics, ctx);
  const waitsLeft = literalLeft || waitsForPeer(node.operatorToken.kind, node.left);
  let right = waitsLeft ? operand(node.right, undefined) : undefined;
  notePeerOfBitwiseNot(node.operatorToken.kind, node.left, right?.type);
  let left = operand(node.left, literalLeft ? right?.type : undefined);
  const rightMark = scope.hoistMark();
  if (!waitsLeft) {
    notePeerOfBitwiseNot(node.operatorToken.kind, node.right, left?.type);
    right = operand(node.right, literalRight ? left?.type : undefined);
  }
  const rightSetup =
    logicalOperator(node.operatorToken.kind) !== undefined ? scope.takeHoisted(rightMark) : [];
  if (!left || !right) return undefined;
  const unionOperands = lowerUnionBinary(node, left, right, sourceFile, scope, diagnostics);
  if (unionOperands !== 'not-a-union-op') return unionOperands;
  const opKind = node.operatorToken.kind;
  const site: QuotientSite = { node, sourceFile, diagnostics };
  if (
    (isValueSensitive(opKind) || opKind === SyntaxKind.GreaterThanGreaterThanToken) &&
    refuseTwoReadingOperand(node, left, right, site, scope)
  )
    return undefined;
  noteAbstractDivision(
    node,
    sourceFile,
    (name) => scope.resolveCallee(name) === undefined && scope.resolve(name) === undefined,
  );
  const equality = lowerOptionalEquality(node, left, right, sourceFile, scope, diagnostics);
  if (equality !== 'not-optional') return equality;
  if (refuseKeyOperands(node, left.type, right.type, sourceFile, diagnostics)) return undefined;
  if (
    !scope.preservesConstantF32() ||
    typeKey(left.type) !== 'f32' ||
    typeKey(right.type) !== 'f32'
  ) {
    [left, right] = pair(left, right, node.left, node.right);
  }
  const arith = arithOperator(node.operatorToken.kind);
  if (arith !== undefined) {
    const zero = moduleZeroDivision(arith, left, right, node, {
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
      (isKindlessBitwise(la) || isKindlessBitwise(ra)) &&
      (isKindlessBitwise(la) || writtenIntegerOperand(node.left)) &&
      (isKindlessBitwise(ra) || writtenIntegerOperand(node.right))
    ) {
      const type = isKindlessBitwise(la) ? la.type : ra.type;
      const tree: Expr = { op: 'binop', type, bop: arith, a: la, b: ra };
      if (arith === '/') {
        noteKindlessDivision(tree, {
          node,
          sourceFile,
          left: isKindlessBitwise(la),
          right: isKindlessBitwise(ra),
        } satisfies KindlessDivision);
      }
      if (foldKindless(tree) !== undefined) {
        return foldKindlessOrRefuse(tree, node, sourceFile, diagnostics);
      }
    }
    if (arith === '*') {
      const mixed = matVecMul(left, right);
      if (mixed) return mixed;
    }
    let refusedQuotient: Expr | undefined;
    if (arith === '/') {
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
        const peerEdit = quotientPeerEdit(site, [lo, ro], text);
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
            site,
          );
        refusedQuotient =
          contextual !== undefined && intElem(contextual) !== undefined
            ? integerAt(contextual)
            : floatQuotient(l, r, integerAt, site);
      }
    }
    if (refusedQuotient !== undefined) return refusedQuotient;
    if (typeKey(left.type) !== typeKey(right.type)) {
      const broadcast = broadcastResultType(left.type, right.type, arith);
      if (broadcast) {
        if (refuseOperatorKind(arith, broadcast, node, sourceFile, diagnostics)) return undefined;
        return { op: 'binop', type: broadcast, bop: arith, a: left, b: right };
      }
      const widened = f64WidenResultType(left.type, right.type, arith);
      if (widened) return { op: 'binop', type: widened, bop: arith, a: left, b: right };
      refuseNumericMismatch(
        node.operatorToken.getText(sourceFile),
        left,
        right,
        node,
        sourceFile,
        diagnostics,
      );
      return undefined;
    }
    if (refuseOperatorKind(arith, left.type, node, sourceFile, diagnostics)) return undefined;
    if (left.type.kind === 'mat' && (arith === '/' || arith === '%')) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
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
          ? ` transpose(${node.right.getText(sourceFile)}) turns this pair into one that meets.`
          : '';
      pushDiag(
        diagnostics,
        sourceFile,
        node,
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
        node,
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
  if (node.operatorToken.kind === SyntaxKind.AsteriskAsteriskToken)
    return lowerPower(left, right, node, sourceFile, diagnostics);
  const bit = bitwiseOperator(node.operatorToken.kind);
  if (bit !== undefined) {
    {
      const [l0, r0] = [left, right];
      left = integerOperand(left, node.left);
      right = integerOperand(right, node.right);
      if (left !== l0 || right !== r0) [left, right] = pair(left, right, node.left, node.right);
    }
    if (bit === '<<' || bit === '>>')
      return lowerShift(bit, left, right, node, sourceFile, scope, diagnostics);
    const valueOf = (e: Expr): number | undefined => {
      const lit = foldNumericLit(abstractLiteralOf(e) ?? e);
      if (lit.op === 'lit' && typeof lit.value === 'number') return lit.value;
      return foldConstNumber(e, scope);
    };
    const kindless = (peer: Expr): 'int' | 'u32' => {
      const v = valueOf(peer);
      return v !== undefined && v > 2147483647 ? 'u32' : 'int';
    };
    left = bitOperandLeaf(left, node.left, scope);
    right = bitOperandLeaf(right, node.right, scope);
    const leftKindless = isKindlessBitwise(left);
    const rightKindless = isKindlessBitwise(right);
    const noKind = (e: Expr, n: Expression, peerKindless: boolean): boolean =>
      isKindlessBitwise(e) ||
      (writtenIntegerOperand(n) && (intElem(e.type) === undefined || peerKindless));
    let kindlessPair = false;
    if (noKind(left, node.left, rightKindless) && noKind(right, node.right, leftKindless)) {
      const [lv, rv] = [valueOf(left), valueOf(right)];
      const big = [
        [lv, left],
        [rv, right],
      ]
        .filter(([, e]) => !isKindlessBitwise(e as Expr))
        .map(([v]) => v as number | undefined)
        .find((v) => v !== undefined && v > 2147483647);
      const negative = [
        [lv, node.left],
        [rv, node.right],
      ].find(([v]) => v !== undefined && (v as number) < 0);
      if (big !== undefined && negative !== undefined) {
        const v = negative[0] as number;
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `Bitwise "${bit}" has no integer type for ${String(big)} and ${String(v)}: ` +
            `${String(big)} is a u32, and a u32 does not hold ${String(v)}. Write ` +
            `${String(v)} as its u32 bits, ${String(v >>> 0)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      const kind = big !== undefined ? u32T : i32T;
      const [l, r] = [left, right];
      left = softDemands(() => retargetIntLitCtx(l, node.left, kind));
      right = softDemands(() => retargetIntLitCtx(r, node.right, kind));
      const tree: Expr = { op: 'binop', type: kind, bop: bit, a: left, b: right };
      if (foldKindless(tree) !== undefined) {
        return foldKindlessOrRefuse(tree, node, sourceFile, diagnostics);
      }
      kindlessPair = true;
    }
    if (
      !kindlessPair &&
      refuseKindlessPastTypedPeer(left, node.left, right, node.right, sourceFile, diagnostics)
    )
      return undefined;
    noteDemand(left, intElem(right.type) === undefined ? kindless(right) : right.type);
    noteDemand(right, intElem(left.type) === undefined ? kindless(left) : left.type);
    const float = [left.type, right.type].find(isFloatBitOperand);
    if (float !== undefined && !isWholeF32Pair(left, right, scope)) {
      refuseBitwiseFloat(bit, float, left, right, node, sourceFile, diagnostics);
      return undefined;
    }
    if (typeKey(left.type) !== typeKey(right.type)) {
      refuseNumericMismatch('bitwise', left, right, node, sourceFile, diagnostics);
      return undefined;
    }
    if (refuseOperatorKind(bit, left.type, node, sourceFile, diagnostics)) return undefined;
    const result: Expr = { op: 'binop', type: left.type, bop: bit, a: left, b: right };
    return kindlessPair ? foldKindlessOrRefuse(result, node, sourceFile, diagnostics) : result;
  }
  const log = logicalOperator(node.operatorToken.kind);
  if (log !== undefined) {
    if (typeKey(left.type) !== 'bool' || typeKey(right.type) !== 'bool') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Logical "${log}" requires bool operands.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (rightSetup.length > 0) {
      const fixed: Expr = { op: 'lit', type: boolT, value: log === '||' };
      return log === '&&'
        ? scope.selectWithSetup(left, right, fixed, rightSetup)
        : scope.selectWithSetup(left, fixed, right, [], rightSetup);
    }
    return { op: 'logical', type: boolT, lop: log, a: left, b: right };
  }
  const cmp = compareOperator(node.operatorToken.kind);
  if (cmp !== undefined) {
    if (typeKey(left.type) === 'f32' && typeKey(right.type) === 'f32') {
      for (const [e, n] of [
        [left, node.left],
        [right, node.right],
      ] as const) {
        readKindlessExactly(e);
        refuseHeldComparison(e);
        if (isIntegerQuotient(e)) noteWrittenDivisionRead(skipParens(n), sourceFile, 'read');
      }
    }
    if (f64WidenResultType(left.type, right.type, '-') !== undefined) {
      return { op: 'compare', type: boolT, cop: cmp, a: left, b: right };
    }
    if (typeKey(left.type) !== typeKey(right.type)) {
      refuseNumericMismatch('compare', left, right, node, sourceFile, diagnostics);
      return undefined;
    }
    if (left.type.kind === 'vec' || isVec64(left.type)) {
      if (left.type.kind === 'vec' && left.type.elem === 'bool' && cmp !== '==' && cmp !== '!=') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `"${cmp}" has no meaning on ${authorTypeText(left.type)}: compare bool vectors with === or !==, or reduce them with any() or all().`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      return {
        op: 'compare',
        type: { kind: 'vec', n: left.type.n, elem: 'bool' },
        cop: cmp,
        a: left,
        b: right,
      };
    }
    if (
      refuseOperatorKind(
        node.operatorToken.getText(sourceFile),
        left.type,
        node,
        sourceFile,
        diagnostics,
      )
    ) {
      return undefined;
    }
    return { op: 'compare', type: boolT, cop: cmp, a: left, b: right };
  }
  if (node.operatorToken.kind === SyntaxKind.GreaterThanGreaterThanGreaterThanToken) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'Unsigned right shift >>> is not supported.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  pushDiag(diagnostics, sourceFile, node, 'Unsupported binary operator.', TS_CODES.UNSUPPORTED);
  return undefined;
}
