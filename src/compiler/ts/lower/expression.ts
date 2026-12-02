// Implements: Rule 7.4, Rule 7.10 (docs/language-design.md; traced in reqs/).
import {
  isUndecidedRead,
  markInferredRead,
  noteDemand,
  quietDemands,
  softDemands,
} from '../use-inference.js';
import {
  carriedByCall,
  abstractLiteralOf,
  genericDivisionRemedy,
  isAbstractRead,
  isIntegerWrittenRead,
  markAbstractRead,
  markCarriedRead,
  noteAbstractDivision,
  noteCheckedRefusal,
  noteZeroDivision,
  noteWrittenDivision,
  noteWrittenDivisionRead,
  noteForcedRead,
  readTypeFor,
  kindlessSource,
  provenTyped,
  refuseTwoReadings,
  twoReadingsOf,
} from '../abstract-const.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { placeOf } from './place-of.js';
import ts from 'typescript';
import { F32_MAX } from '../../../core/f32-max.js';
import type { Expr, BinOp, CmpOp, LogOp } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { f32T, boolT, i32T, u32T, isF64, isVec64 } from '../../../core/ir/types.js';
import {
  holdReadings,
  integerQuotientIn,
  floatQuotient,
  pastI32Readings,
  quotientPeerEdit,
  refuseHeldComparison,
} from './integer-quotient.js';
import type { QuotientSite } from './integer-quotient.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, dropsRecoveredUse, irNameOf, type LoweringScope } from '../context.js';
import { resolveLangConst, resolveMathConst } from '../math-alias.js';
import { mathBindingOf } from '../math-binding.js';
import { removedConstantSentence } from '../removed-names.js';
import { refusedBySemantics } from '../semantic.js';
import {
  constF32OutOfRange,
  constShiftAmountOutOfRange,
  foldConstComponents,
  foldConstNumber,
} from '../loop-bound.js';
import {
  broadcastResultType,
  f64WidenResultType,
  numericMismatch,
  retargetLit,
} from '../numeric.js';
import {
  foldNumericLit,
  isIntegerLiteralTree,
  isKindlessBitwise,
  isKindlessModuleConst,
  kindlessOrigin,
  kindlessDeclaration,
  kindlessReadings,
  readingsOf,
  statesType,
  foldKindless,
  markKindlessLeaf,
  noteKindlessDivision,
  noteKindlessRefusal,
  replaceRefusal,
  type RefusalCell,
  retractKindlessRefusal,
  integerQuotientAt,
  isIntegerQuotient,
  readKindlessExactly,
  markQuotientRead,
  retractOperandRefusals,
  intLiteralRangeMessage,
  retargetIntLitCtx,
  shiftAmountMessage,
} from '../lit-coerce.js';
import { foldF64ModuleConst } from '../module-const-f64.js';
import { mapTsTypeToShaderType, writesRefusedType } from '../type-map.js';
import { lowerIndex, lowerSelect, matVecMul } from './index-select.js';
import { lowerArrayLiteral, refuseListSpread } from './expression-array.js';
import { refuseBareAtomic } from './atomics.js';
import { declarationOf } from './closures.js';
import { lowerThis } from './class-methods.js';
import { readModuleConst } from './module-read.js';
import { lowerCallOrArray, lowerNewOrArray } from './array-constructor/lower.js';
import { bitwiseFloatMessage, isFloatBitOperand } from './expression/bitwise-float.js';
import { lowerObjectLiteral, lowerPropertyAccess } from './expression-prop.js';
import { makeDiagnostic } from '../diagnostic.js';
import { pushDiag } from './push-diag.js';
import { withSpan } from '../span.js';
import { workgroupStageMessage } from '../stage-restrictions.js';
import { TS_CODES } from '../codes.js';
import { refuseIdentityKind, refuseNegationKind, refuseOperatorKind } from './operator-kinds.js';
import { unknownNameAlreadyReported } from '../refused-names.js';
import { recordLoweredExpression } from '../symbols.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { f32RangeSentence, refuseConstCall } from './const-call.js';
import { keyTypeText, keysOf, sameKeys } from '../key-types.js';
import { isOptional, optionalInner, presentOf } from '../optional.js';
import {
  lowerNullish,
  lowerOptionalEquality,
  lowerOptionalOperand,
  lowerOptionalRead,
  lowerUndefinedTest,
  lowerUndefinedValue,
  convertOptional,
  noteValueType,
  optionalConditionSentence,
  refuseNonNull,
  refuseOptionalUse,
  refuseOptionalWhereInnerWanted,
} from './optional-values.js';
import { unknownValueSentence } from '../unknown-sentences.js';
import { carriedOf } from '../inferred-origin.js';
export { unknownIdentifierSentence } from '../unknown-sentences.js';

function arithOperator(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.PlusToken:
      return '+';
    case ts.SyntaxKind.MinusToken:
      return '-';
    case ts.SyntaxKind.AsteriskToken:
      return '*';
    case ts.SyntaxKind.SlashToken:
      return '/';
    case ts.SyntaxKind.PercentToken:
      return '%';
    default:
      return undefined;
  }
}

function bitwiseOperator(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.AmpersandToken:
      return '&';
    case ts.SyntaxKind.BarToken:
      return '|';
    case ts.SyntaxKind.CaretToken:
      return '^';
    case ts.SyntaxKind.LessThanLessThanToken:
      return '<<';
    case ts.SyntaxKind.GreaterThanGreaterThanToken:
      return '>>';
    default:
      return undefined;
  }
}

function logicalOperator(kind: ts.SyntaxKind): LogOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.AmpersandAmpersandToken:
      return '&&';
    case ts.SyntaxKind.BarBarToken:
      return '||';
    default:
      return undefined;
  }
}

function compareOperator(kind: ts.SyntaxKind): CmpOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.LessThanToken:
      return '<';
    case ts.SyntaxKind.GreaterThanToken:
      return '>';
    case ts.SyntaxKind.LessThanEqualsToken:
      return '<=';
    case ts.SyntaxKind.GreaterThanEqualsToken:
      return '>=';
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
      return '==';
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return '!=';
    case ts.SyntaxKind.EqualsEqualsToken:
      return '==';
    case ts.SyntaxKind.ExclamationEqualsToken:
      return '!=';
    default:
      return undefined;
  }
}

function runtimeTypeTestSentence(kind: ts.SyntaxKind): string | undefined {
  switch (kind) {
    case ts.SyntaxKind.InstanceOfKeyword:
      return;
      '"instanceof" asks what a value is at run time. A struct on the GPU is its fields and ' +
        'nothing else — no type tag to read — and every call this file emits is resolved at ' +
        'compile time, so a base-typed value is its base. Give the struct a field saying which ' +
        'kind it holds, and branch on that.';
    case ts.SyntaxKind.InKeyword:
      return;
      '"in" asks which fields a value has at run time. A struct on the GPU has exactly the ' +
        'fields its type declares, known at compile time, so the answer is already in the type: ' +
        'write the field access.';
    default:
      return undefined;
  }
}

function isValueSensitive(kind: ts.SyntaxKind): boolean {
  switch (kind) {
    case ts.SyntaxKind.SlashToken:
    case ts.SyntaxKind.PercentToken:
    case ts.SyntaxKind.LessThanToken:
    case ts.SyntaxKind.GreaterThanToken:
    case ts.SyntaxKind.LessThanEqualsToken:
    case ts.SyntaxKind.GreaterThanEqualsToken:
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return true;
    default:
      return false;
  }
}

function lowerTypeClaim(
  node: ts.Expression,
  typeNode: ts.TypeNode,
  keyword: 'as' | 'satisfies',
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined {
  const operand = (node as ts.AsExpression | ts.SatisfiesExpression | ts.TypeAssertion).expression;
  const isConst =
    ts.isTypeReferenceNode(typeNode) &&
    ts.isIdentifier(typeNode.typeName) &&
    typeNode.typeName.text === 'const';
  const claimed = isConst ? undefined : mapTsTypeToShaderType(typeNode, sourceFile, /* quiet */ []);
  if (claimed === undefined && writesRefusedType(typeNode, sourceFile)) return undefined;
  const lowered = lowerExpression(operand, sourceFile, scope, diagnostics, claimed ?? contextual);
  if (!lowered || claimed === undefined) return lowered;
  if (typeKey(lowered.type) !== typeKey(claimed)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${keyword}" states a type, it does not convert: "${node.getText(sourceFile)}" is ` +
        `${authorTypeText(lowered.type)}, not ${typeNode.getText(sourceFile)}. Write ` +
        `${typeNode.getText(sourceFile)}(...) to convert, or drop the "${keyword}".`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return lowered;
}

export function lowerExpression(
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  if (keysOf(contextual) !== undefined && isNumberLiteral(skipParens(node))) {
    pushDiag(
      diagnostics,
      sourceFile,
      placeOf(node),
      keyMismatchSentence(node.getText(sourceFile), contextual!, undefined),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  let value = lowerExpressionNode(node, sourceFile, scope, diagnostics, contextual);
  if (value?.op === 'call')
    markCarriedRead(value, skipParens(node), carriedByCall(sourceFile, value.fn));
  if (value !== undefined) noteValueType(node, value.type);
  if (refuseOptionalWhereInnerWanted(value, node, contextual, sourceFile, diagnostics))
    return undefined;
  if (value !== undefined && keysDisagree(contextual, value.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      placeOf(node),
      keyMismatchSentence(node.getText(sourceFile), contextual!, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    value = undefined;
  }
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
  return lowered;
}

function lowerExpressionNode(
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const alias = scope.chainAlias(node);
  if (alias !== undefined) return alias();
  if (ts.isParenthesizedExpression(node))
    return lowerExpression(node.expression, sourceFile, scope, diagnostics, contextual);
  if (ts.isIdentifier(node))
    return lowerIdentifier(node, sourceFile, scope, diagnostics, contextual);
  const innerCtx = optionalInner(contextual) ?? contextual;
  if (node.kind === ts.SyntaxKind.NullKeyword)
    return lowerUndefinedValue(node, contextual, sourceFile, scope, diagnostics);
  if (node.kind === ts.SyntaxKind.ThisKeyword)
    return lowerThis(node, sourceFile, scope, diagnostics);
  if (ts.isNewExpression(node)) return lowerNewOrArray(node, sourceFile, scope, diagnostics);
  if (ts.isNumericLiteral(node)) {
    const v = Number(node.text);
    if (Number.isFinite(v) && Math.abs(v) > F32_MAX) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${node.text} is outside the range of f32 (about ±3.4e38), and there is no wider ` +
          `type here for it to take.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'lit', type: f32T, value: v };
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return { op: 'lit', type: boolT, value: true };
  if (node.kind === ts.SyntaxKind.FalseKeyword) return { op: 'lit', type: boolT, value: false };
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
    if (
      node.operator === ts.SyntaxKind.PlusPlusToken ||
      node.operator === ts.SyntaxKind.MinusMinusToken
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
    if (ts.isPrefixUnaryExpression(node))
      return lowerPrefixUnary(node, sourceFile, scope, diagnostics);
  }
  if (ts.isObjectLiteralExpression(node))
    return lowerObjectLiteral(node, sourceFile, scope, diagnostics, innerCtx);
  if (ts.isBinaryExpression(node))
    return lowerBinary(node, sourceFile, scope, diagnostics, contextual);
  if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
    return lowerTypeClaim(node, node.type, 'as', sourceFile, scope, diagnostics, innerCtx);
  }
  if (ts.isSatisfiesExpression(node)) {
    return lowerTypeClaim(node, node.type, 'satisfies', sourceFile, scope, diagnostics, innerCtx);
  }
  if (ts.isNonNullExpression(node)) {
    if (refuseNonNull(node, scope, sourceFile, diagnostics)) return undefined;
    return lowerExpression(node.expression, sourceFile, scope, diagnostics, contextual);
  }
  if (ts.isCallExpression(node)) {
    if (refusedBySemantics(node)) return undefined;
    const call = lowerCallOrArray(node, sourceFile, scope, diagnostics, innerCtx);
    return call?.op === 'call' ? withSpan(call, sourceFile, node) : call;
  }
  if (ts.isPropertyAccessExpression(node))
    return lowerPropertyAccess(node, sourceFile, scope, diagnostics);
  if (ts.isElementAccessExpression(node)) return lowerIndex(node, sourceFile, scope, diagnostics);
  if (ts.isConditionalExpression(node))
    return lowerSelect(node, sourceFile, scope, diagnostics, contextual);
  if (ts.isArrayLiteralExpression(node)) {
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
  if (node.kind === ts.SyntaxKind.SuperKeyword) {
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
  if (ts.isStringLiteralLike(node) && keysOf(contextual) !== undefined) {
    return keyLiteral(node, contextual!, sourceFile, diagnostics);
  }
  if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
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

function declaresValue(decl: ts.Node | undefined): boolean {
  if (decl === undefined) return false;
  if (!ts.isModuleDeclaration(decl)) return true;
  const body = decl.body;
  if (body === undefined) return false;
  if (ts.isModuleDeclaration(body)) return declaresValue(body);
  if (!ts.isModuleBlock(body)) return false;
  return body.statements.some(
    (st) =>
      !ts.isInterfaceDeclaration(st) &&
      !ts.isTypeAliasDeclaration(st) &&
      (!ts.isModuleDeclaration(st) || declaresValue(st)),
  );
}

function lowerIdentifier(
  node: ts.Identifier,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const mathBound = mathBindingOf(node);
  if (mathBound !== undefined) {
    const value = resolveMathConst(mathBound.member);
    if (value !== undefined) return { op: 'lit', type: f32T, value };
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${node.text}" is Math.${mathBound.member}, a function alias. Call it.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const binding = scope.resolve(node.text);
  if (!binding) {
    if (node.text === 'undefined') {
      return lowerUndefinedValue(node, contextual, sourceFile, scope, diagnostics);
    }
    const removedConst = removedConstantSentence(node.text);
    if (removedConst !== undefined && !declaresValue(declarationOf(node))) {
      pushDiag(diagnostics, sourceFile, node, removedConst, TS_CODES.UNKNOWN_NAME);
      return undefined;
    }
    const c = resolveLangConst(node.text);
    const declared = c === undefined ? undefined : declarationOf(node);
    if (c !== undefined && !declaresValue(declared)) return { op: 'lit', type: f32T, value: c };
    if (
      scope.resolveCallee(node.text) !== undefined ||
      scope.isGenericFunction(node.text) ||
      (declared !== undefined &&
        ts.isFunctionDeclaration(declared) &&
        !scope.declarationRefused(node.text))
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${node.text}" is a function, and a shader has no function values: nothing at run ` +
          `time can hold one, return one or choose between two. Call it where its value is ` +
          `needed, "${node.text}(...)", or hand it to a parameter that takes a function ` +
          `(Rule 8.18).`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (scope.declarationRefused(node.text)) return undefined;
    if (unknownNameAlreadyReported(node, node.text, sourceFile, diagnostics)) return undefined;
    const sentence = unknownValueSentence(node);
    if (sentence !== undefined) {
      pushDiag(diagnostics, sourceFile, node, sentence, TS_CODES.UNKNOWN_NAME);
    }
    return undefined;
  }
  switch (binding.kind) {
    case 'param':
      if (isOptional(binding.type)) {
        return lowerOptionalRead(node, binding, contextual, sourceFile, diagnostics);
      }
      return markInferredRead(
        markCarriedRead(
          markAbstractRead(
            { op: 'param', type: binding.type, name: irNameOf(binding) },
            node,
            binding.abstract,
          ),
          node,
          carriedOf(binding.carries, binding.inferred),
        ),
        node,
        binding.inferred,
      );
    case 'module':
      return readModuleConst(binding, node);
    case 'modvar': {
      const stage = scope.currentStage();
      if (binding.space === 'workgroup' && (stage === 'vertex' || stage === 'fragment')) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          workgroupStageMessage(node.text, stage),
          TS_CODES.MODULE_VAR,
        );
        return undefined;
      }
      if (refuseBareAtomic(binding.type, node, sourceFile, scope, diagnostics)) return undefined;
      const ref: Expr = { op: 'varref', type: binding.type, name: irNameOf(binding) };
      return markInferredRead(
        markCarriedRead(
          binding.space === 'workgroup' ? withSpan(ref, sourceFile, node) : ref,
          node,
          carriedOf(undefined, binding.inferred),
        ),
        node,
        binding.inferred,
      );
    }
    case 'binding':
    case 'local':
      if (dropsRecoveredUse(sourceFile, binding)) return undefined;
      if (refuseBareAtomic(binding.type, node, sourceFile, scope, diagnostics)) return undefined;
      if (binding.kind === 'local' && isOptional(binding.type)) {
        return lowerOptionalRead(node, binding, contextual, sourceFile, diagnostics);
      }
      {
        const forced = readTypeFor(binding.abstract);
        if (forced !== undefined && binding.abstract !== undefined) {
          noteForcedRead(node, binding.abstract, forced);
          return { op: 'lit', type: forced, value: binding.abstract.value };
        }
      }
      return markInferredRead(
        markCarriedRead(
          markAbstractRead(
            markQuotientRead(
              { op: 'varref', type: binding.type, name: irNameOf(binding) },
              binding,
              node,
            ),
            node,
            binding.abstract,
          ),
          node,
          carriedOf(binding.carries, binding.inferred),
        ),
        node,
        binding.inferred,
      );
    case 'override':
      return { op: 'overrideref', type: binding.type, name: binding.name };
    default: {
      const never: never = binding.kind;
      throw new Error(`typeshade: unhandled BindingKind ${String(never)}`);
    }
  }
}

function lowerPrefixUnary(
  node: ts.PrefixUnaryExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.operator === ts.SyntaxKind.ExclamationToken) {
    const sentence = optionalConditionSentence(node.operand, scope, sourceFile);
    if (sentence !== undefined) {
      pushDiag(diagnostics, sourceFile, node.operand, sentence, TS_CODES.TYPE_MISMATCH);
      return undefined;
    }
  }
  let operand = lowerExpression(node.operand, sourceFile, scope, diagnostics);
  if (!operand) return undefined;
  if (refuseOptionalUse(operand, node.operand, sourceFile, diagnostics)) return undefined;
  if (node.operator === ts.SyntaxKind.MinusToken) {
    if (isKindlessBitwise(operand)) {
      const negated: Expr = { op: 'unop', type: operand.type, a: operand };
      return foldKindlessOrRefuse(negated, node, sourceFile, diagnostics);
    }
    const k = operand.type.kind === 'vec' ? operand.type.elem : typeKey(operand.type);
    if (k === 'u32') {
      const n = operand.type.kind === 'vec' ? operand.type.n : 0;
      const zero = n === 0 ? '0u' : `vec${String(n)}u(0u)`;
      const signed = n === 0 ? 'i32(x)' : `vec${String(n)}i(x)`;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Unary "-" is not defined on ${authorTypeText(operand.type)}; WGSL has no negation for an ` +
          `unsigned integer. Write ${zero} - x to wrap, or ${signed} to change kind first.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (refuseNegationKind(operand.type, node, sourceFile, diagnostics)) return undefined;
    return { op: 'unop', type: operand.type, a: operand };
  }
  if (node.operator === ts.SyntaxKind.PlusToken) {
    const k = operand.type.kind === 'vec' ? operand.type.elem : typeKey(operand.type);
    if (k === 'bool') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Unary "+" requires a numeric operand, got ${authorTypeText(operand.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (refuseIdentityKind(operand.type, node, sourceFile, diagnostics)) return undefined;
    return operand;
  }
  if (node.operator === ts.SyntaxKind.TildeToken) {
    noteDemand(operand, 'int');
    operand = bitOperandLeaf(integerOperand(operand, node.operand), node.operand, scope);
    let written: Expr | undefined;
    if (noKindOperand(operand, node.operand)) {
      const lit = foldNumericLit(operand);
      const kind =
        lit.op === 'lit' && typeof lit.value === 'number' && lit.value > 2147483647 ? u32T : i32T;
      const lowered = (written = operand);
      operand = softDemands(() => retargetIntLitCtx(lowered, node.operand, kind));
    }
    const k = operand.type.kind === 'vec' ? operand.type.elem : typeKey(operand.type);
    if (k !== 'i32' && k !== 'u32') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Unary "~" requires an i32 or u32 operand, got ${authorTypeText(operand.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    const complement: Expr & { op: 'call' } = {
      op: 'call',
      type: operand.type,
      fn: '~',
      args: [operand],
    };
    if (!written) return complement;
    return foldKindlessOrRefuse(complement, node, sourceFile, diagnostics);
  }
  if (node.operator === ts.SyntaxKind.ExclamationToken) {
    if (operand.type.kind === 'vec' && operand.type.elem === 'bool') {
      const no: Expr = { op: 'lit', type: boolT, value: false };
      return {
        op: 'compare',
        type: operand.type,
        cop: '==',
        a: operand,
        b: {
          op: 'construct',
          type: operand.type,
          args: Array.from({ length: operand.type.n }, () => no),
        },
      };
    }
    if (typeKey(operand.type) !== 'bool') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Unary "!" requires a bool operand, got ${authorTypeText(operand.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'compare',
      type: boolT,
      cop: '==',
      a: operand,
      b: { op: 'lit', type: boolT, value: false },
    };
  }
  pushDiag(diagnostics, sourceFile, node, 'Unsupported unary operator.', TS_CODES.UNSUPPORTED);
  return undefined;
}

function pair(left: Expr, right: Expr, lNode: ts.Expression, rNode: ts.Expression): [Expr, Expr] {
  return [
    lendsNoType(rNode)
      ? quietDemands(() => retargetLit(left, lNode, right.type))
      : retargetLit(left, lNode, right.type),
    lendsNoType(lNode)
      ? quietDemands(() => retargetLit(right, rNode, left.type))
      : retargetLit(right, rNode, left.type),
  ];
}

function writtenIntegerOperand(node: ts.Expression): boolean {
  if (isIntegerLiteralTree(node) || isIntegerWrittenRead(node)) return true;
  const inner = ts.isParenthesizedExpression(node) ? node.expression : node;
  if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.MinusToken) {
    return writtenIntegerOperand(inner.operand);
  }
  const k = ts.isBinaryExpression(inner) ? inner.operatorToken.kind : undefined;
  return (
    ts.isBinaryExpression(inner) &&
    (k === ts.SyntaxKind.PercentToken ||
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken) &&
    writtenIntegerOperand(inner.left) &&
    writtenIntegerOperand(inner.right)
  );
}

function foldKindlessOrRefuse(
  tree: Expr,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const verdict = foldKindless(tree);
  if (verdict === undefined) return tree;
  retractOperandRefusals(tree);
  let cell: RefusalCell | undefined;
  const pending = (
    diagnostic: TsCompilerDiagnostic,
    at?: (peer: ShaderType) => TsCompilerDiagnostic,
  ): Expr => {
    cell = noteKindlessRefusal(verdict.lit, {
      diagnostic,
      into: diagnostics,
      kind: verdict.kind,
      value: 'value' in verdict ? verdict.value : 0,
      ...(at !== undefined ? { at } : {}),
    });
    return verdict.lit;
  };
  switch (verdict.kind) {
    case 'int':
      return verdict.lit;
    case 'readings': {
      const bin = node as ts.BinaryExpression;
      const left = bin.left.getText(sourceFile);
      const right = bin.right.getText(sourceFile);
      return pending(
        makeDiagnostic(
          sourceFile,
          node,
          `Bitwise ">>" over ${left}, which only a u32 holds, gives ${String(verdict.u32)} on ` +
            `its u32 bits and ${String(verdict.ts)} in TypeScript, so it does not say which it ` +
            `means. Write "u32(${left}) >> ${right}" for the u32 shift.`,
          TS_CODES.TYPE_MISMATCH,
        ),
      );
    }
    case 'outside':
      return pending(
        makeDiagnostic(
          sourceFile,
          node,
          intLiteralRangeMessage(verdict.value, verdict.value < 0 ? i32T : u32T),
          TS_CODES.TYPE_MISMATCH,
        ),
        (peer) =>
          makeDiagnostic(
            sourceFile,
            node,
            intLiteralRangeMessage(verdict.value, peer),
            TS_CODES.TYPE_MISMATCH,
          ),
      );
    case 'quotient': {
      const root = node as ts.Expression;
      const state: { peer?: ShaderType; edit?: string | null; allowed?: readonly string[] } = {};
      const known = new Map<string, string>();
      const editIn = (type: ShaderType | undefined): string => {
        const key = type === undefined ? '' : typeKey(type);
        let edit = known.get(key);
        if (edit === undefined) known.set(key, (edit = treeQuotientEdit(root, sourceFile, type)));
        return edit;
      };
      const diagnostic = (): TsCompilerDiagnostic =>
        quotientDiagnostic(
          root,
          sourceFile,
          state.edit === undefined ? editIn(state.peer) : state.edit,
          state.peer,
          treeQuotientEdit(root, sourceFile, state.peer, false),
          state.allowed,
        );
      const lit = pending(diagnostic(), (peer) => {
        state.peer = peer;
        state.edit = undefined;
        return diagnostic();
      });
      const held = cell!;
      noteCheckedRefusal(sourceFile, {
        node: root,
        peer: () => (state.peer === undefined ? undefined : typeKey(state.peer)),
        edit: (type) => editIn(type === 'f32' ? undefined : { kind: 'scalar', scalar: type }),
        current: () => held.diagnostic,
        restate: (edit, allowed) => {
          state.edit = edit;
          state.allowed = allowed;
          replaceRefusal(held, diagnostic());
        },
      });
      return lit;
    }
  }
}

interface KindlessDivision {
  readonly node: ts.BinaryExpression;
  readonly sourceFile: ts.SourceFile;
  readonly left: boolean;
  readonly right: boolean;
}

function treeQuotientEdit(
  root: ts.Expression,
  sourceFile: ts.SourceFile,
  peer?: ShaderType,
  value = true,
  subjects?: { text: string; value?: number; readings?: boolean }[],
): string {
  const type = peer === undefined ? 'f32' : typeKey(peer);
  const written = (n: ts.Expression): boolean => {
    const inner = skipParens(n);
    return isIntegerLiteralTree(inner) || (ts.isNumericLiteral(inner) && peer === undefined);
  };
  const valueOf = (n: ts.Expression): number | undefined => {
    if (ts.isParenthesizedExpression(n)) return valueOf(n.expression);
    if (ts.isNumericLiteral(n)) return Number(n.text);
    if (ts.isPrefixUnaryExpression(n)) {
      const a = valueOf(n.operand);
      if (a === undefined) return undefined;
      return n.operator === ts.SyntaxKind.MinusToken
        ? -a
        : n.operator === ts.SyntaxKind.TildeToken
          ? ~a
          : undefined;
    }
    if (!ts.isBinaryExpression(n)) return undefined;
    const a = valueOf(n.left);
    const b = valueOf(n.right);
    if (a === undefined || b === undefined) return undefined;
    switch (n.operatorToken.kind) {
      case ts.SyntaxKind.PlusToken:
        return a + b;
      case ts.SyntaxKind.MinusToken:
        return a - b;
      case ts.SyntaxKind.AsteriskToken:
        return a * b;
      case ts.SyntaxKind.SlashToken:
        return a / b;
      case ts.SyntaxKind.PercentToken:
        return a % b;
      case ts.SyntaxKind.BarToken:
        return a | b;
      case ts.SyntaxKind.AmpersandToken:
        return a & b;
      case ts.SyntaxKind.CaretToken:
        return a ^ b;
      case ts.SyntaxKind.LessThanLessThanToken:
        return a << b;
      case ts.SyntaxKind.GreaterThanGreaterThanToken:
        return a >> b;
      default:
        return undefined;
    }
  };
  let byValue = false;
  const twoReadings = (n: ts.Expression): boolean => {
    const inner = skipParens(n);
    const big = (k: ts.Expression) => {
      const x = skipParens(k);
      return ts.isNumericLiteral(x) && Number(x.text) > 2147483647;
    };
    const bits =
      (ts.isBinaryExpression(inner) &&
        [
          ts.SyntaxKind.BarToken,
          ts.SyntaxKind.AmpersandToken,
          ts.SyntaxKind.CaretToken,
          ts.SyntaxKind.LessThanLessThanToken,
          ts.SyntaxKind.GreaterThanGreaterThanToken,
        ].includes(inner.operatorToken.kind) &&
        (big(inner.left) || big(inner.right))) ||
      (ts.isPrefixUnaryExpression(inner) &&
        inner.operator === ts.SyntaxKind.TildeToken &&
        big(inner.operand));
    const v = valueOf(n);
    return bits && v !== undefined && v < 0;
  };
  const convert = (n: ts.Expression): string => {
    const text = skipParens(n).getText(sourceFile).replace(/\s+/g, ' ');
    const reads = type === 'f32' && twoReadings(n);
    if (subjects !== undefined && !byValue) {
      const at = valueOf(n);
      subjects.push(
        at !== undefined && Number.isInteger(at) && (at < -(2 ** 31) || at > 2 ** 32 - 1)
          ? { text, value: at }
          : twoReadings(n)
            ? { text, readings: true }
            : { text },
      );
    }
    const v = byValue ? valueOf(n) : undefined;
    return v !== undefined && Number.isInteger(v) && (v < -(2 ** 31) || v > 2 ** 32 - 1)
      ? `${type}(${String(v)})`
      : reads
        ? `f32(i32(${text}))`
        : `${type}(${text})`;
  };
  const edit = (both: boolean): string => {
    const walk = (n: ts.Expression): { text: string; typed: boolean } => {
      if (ts.isParenthesizedExpression(n)) {
        const r = walk(n.expression);
        return { text: `(${r.text})`, typed: r.typed };
      }
      if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken) {
        const r = walk(n.operand);
        return { text: `-${r.text}`, typed: r.typed };
      }
      if (ts.isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        const arith =
          k === ts.SyntaxKind.PlusToken ||
          k === ts.SyntaxKind.MinusToken ||
          k === ts.SyntaxKind.AsteriskToken ||
          k === ts.SyntaxKind.PercentToken;
        const between = sourceFile.text.slice(n.left.getEnd(), n.right.getStart(sourceFile));
        if (k === ts.SyntaxKind.SlashToken) {
          let l = walk(n.left);
          let r = walk(n.right);
          if (!l.typed && !r.typed) {
            if (written(n.left) && written(n.right) && peer === undefined) {
              return { text: `${l.text}${between}${r.text}`, typed: true };
            }
            if (both || !written(n.left)) l = { text: convert(n.left), typed: true };
            if (both || !written(n.right) || !l.typed) r = { text: convert(n.right), typed: true };
          } else if (l.typed !== r.typed) {
            if (!r.typed && !written(n.right)) r = { text: convert(n.right), typed: true };
            if (!l.typed && !written(n.left)) l = { text: convert(n.left), typed: true };
          }
          return { text: `${l.text}${between}${r.text}`, typed: true };
        }
        if (arith) {
          let l = walk(n.left);
          let r = walk(n.right);
          if (l.typed && !r.typed && !written(n.right)) r = { text: convert(n.right), typed: true };
          if (r.typed && !l.typed && !written(n.left)) l = { text: convert(n.left), typed: true };
          return { text: `${l.text}${between}${r.text}`, typed: l.typed || r.typed };
        }
      }
      return { text: n.getText(sourceFile), typed: false };
    };
    return walk(root).text.replace(/\s+/g, ' ');
  };
  const first = edit(false);
  if (!value) return first;
  byValue = true;
  return edit(false) === first ? first : edit(false);
}

function quotientDiagnostic(
  root: ts.Expression,
  sourceFile: ts.SourceFile,
  edit: string | null,
  peer: ShaderType | undefined,
  written0: string,
  allowed?: readonly string[],
): TsCompilerDiagnostic {
  const written = root.getText(sourceFile).replace(/\s+/g, ' ');
  const type = peer === undefined ? 'f32' : typeKey(peer);
  const subject = (new RegExp(`${type}\\((.*)$`).exec(written0)?.[1] ?? written).replace(
    /^i32\(/,
    '',
  );
  let depth = 0;
  let end = subject.length;
  for (let i = 0; i < subject.length; i++) {
    if (subject[i] === '(') depth++;
    else if (subject[i] === ')') {
      if (depth === 0) {
        end = i;
        break;
      }
      depth--;
    }
  }
  let remedy: string;
  if (edit !== null) {
    remedy = `Write "${edit}" for the ${edit.includes('f32(') ? 'float' : 'integer'} division.`;
  } else {
    const subjects: { text: string; value?: number; readings?: boolean }[] = [];
    treeQuotientEdit(root, sourceFile, undefined, false, subjects);
    const big = subjects.find((s) => s.value !== undefined);
    const float = allowed === undefined || allowed.includes('f32');
    remedy =
      big === undefined
        ? genericDivisionRemedy(
            subjects.map((s) => s.text),
            subjects.some((s) => s.readings === true)
              ? (allowed ?? ['i32', 'u32', 'f32']).map((t) => (t === 'f32' ? 'f32(i32' : t))
              : allowed,
            { node: root },
          )
        : float
          ? `No integer type holds "${big.text}" (${String(big.value)}), so only the float ` +
            `division chooses it: write "${treeQuotientEdit(root, sourceFile)}".`
          : `No integer type holds "${big.text}" (${String(big.value)}), and the quotient is ` +
            `read as an integer here, so no division of it computes this value.`;
  }
  return makeDiagnostic(
    sourceFile,
    root,
    `"${subject.slice(0, end)}" is an integer by its bit operator, and no operand of "${written}" ` +
      `has a declared type, so the "/" does not say which division it is. ${remedy}`,
    TS_CODES.TYPE_MISMATCH,
  );
}

function bitOperandLeaf(expr: Expr, node: ts.Expression, scope: LoweringScope): Expr {
  if (isKindlessBitwise(expr) || !writtenIntegerOperand(node)) return expr;
  const inner = skipParens(node);
  if (ts.isNumericLiteral(inner) || isIntegerWrittenRead(inner)) return expr;
  if (ts.isPrefixUnaryExpression(inner) && ts.isNumericLiteral(skipParens(inner.operand))) {
    return expr;
  }
  const lit = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  const v =
    lit.op === 'lit' && typeof lit.value === 'number' ? lit.value : foldConstNumber(expr, scope);
  return v !== undefined && Number.isInteger(v)
    ? markKindlessLeaf({ op: 'lit', type: i32T, value: v })
    : expr;
}

function integerOperand(expr: Expr, node: ts.Expression): Expr {
  void node;
  return integerQuotientAt(expr, i32T, true) ?? expr;
}

function noKindOperand(expr: Expr, node: ts.Expression): boolean {
  return (
    isKindlessBitwise(expr) || (intElem(expr.type) === undefined && writtenIntegerOperand(node))
  );
}

function lendsNoType(node: ts.Expression): boolean {
  return isIntegerLiteralTree(node) || isAbstractRead(node) || isUndecidedRead(node);
}

export function divisorIsZero(e: Expr, scope: LoweringScope): boolean {
  if (scope.preservesConstantF32()) return foldF64ModuleConst(e, scope) === 0;
  const parts = foldConstComponents(e, scope);
  return parts !== undefined && parts.some((v) => v === 0);
}

function refuseF32OutOfRange(
  e: Expr,
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const v = constF32OutOfRange(e, scope);
  if (v === undefined) return e;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    f32RangeSentence(node.getText(sourceFile), v),
    TS_CODES.TYPE_MISMATCH,
  );
  return undefined;
}

function lowerBinary(
  node: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const asked = runtimeTypeTestSentence(node.operatorToken.kind);
  if (asked !== undefined) {
    pushDiag(diagnostics, sourceFile, node, asked, TS_CODES.UNSUPPORTED);
    return undefined;
  }
  if (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
    return lowerNullish(node, sourceFile, scope, diagnostics, contextual);
  }
  const test = lowerUndefinedTest(node, sourceFile, scope, diagnostics);
  if (test !== 'not-a-test') return test;
  const typeofOperand = [node.left, node.right].map(skipParens).find(ts.isTypeOfExpression);
  if (typeofOperand !== undefined && isEqualityOperator(node.operatorToken.kind)) {
    const tested = typeofOperand.expression.getText(sourceFile);
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"typeof ${tested}" has no shader form: a value's type is fixed where it is declared. ` +
        `Test an optional value with "${tested} === undefined" or "${tested} !== undefined".`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (logicalOperator(node.operatorToken.kind) !== undefined) {
    for (const side of [node.left, node.right]) {
      const sentence = optionalConditionSentence(side, scope, sourceFile);
      if (sentence !== undefined) {
        pushDiag(diagnostics, sourceFile, side, sentence, TS_CODES.TYPE_MISMATCH);
        return undefined;
      }
    }
  }
  const literalLeft = ts.isStringLiteralLike(skipParens(node.left));
  const literalRight = ts.isStringLiteralLike(skipParens(node.right));
  const whole = isEqualityOperator(node.operatorToken.kind);
  const operand = (side: ts.Expression, ctx: ShaderType | undefined): Expr | undefined =>
    whole && ctx === undefined
      ? lowerOptionalOperand(side, sourceFile, scope, diagnostics)
      : lowerExpression(side, sourceFile, scope, diagnostics, ctx);
  let right = literalLeft ? operand(node.right, undefined) : undefined;
  let left = operand(node.left, literalLeft ? right?.type : undefined);
  const rightMark = scope.hoistMark();
  if (!literalLeft) {
    right = operand(node.right, literalRight ? left?.type : undefined);
  }
  const rightSetup =
    logicalOperator(node.operatorToken.kind) !== undefined ? scope.takeHoisted(rightMark) : [];
  if (!left || !right) return undefined;
  const opKind = node.operatorToken.kind;
  const site: QuotientSite = { node, sourceFile, diagnostics };
  if (isValueSensitive(opKind) || opKind === ts.SyntaxKind.GreaterThanGreaterThanToken) {
    const resolve = (n: string) => scope.resolveIr(n);
    for (const [e, other, n, m] of [
      [left, right, node.left, node.right],
      [right, left, node.right, node.left],
    ] as const) {
      const readings = readingsOf(e, resolve) ?? twoReadingsOf(n);
      if (readings === undefined) continue;
      if (opKind === ts.SyntaxKind.GreaterThanGreaterThanToken && n !== node.left) continue;
      const otherType = typeKey(other.type);
      const typedOther = !isKindlessBitwise(other) && !writtenIntegerOperand(m);
      const folds =
        kindlessReadings(e) !== undefined &&
        (opKind === ts.SyntaxKind.SlashToken ||
          opKind === ts.SyntaxKind.PercentToken ||
          opKind === ts.SyntaxKind.GreaterThanGreaterThanToken) &&
        !typedOther;
      if (folds) continue;
      const peer = typedOther && opKind !== ts.SyntaxKind.GreaterThanGreaterThanToken && otherType;
      const shown = peer === 'i32' ? pastI32Readings(n, readings) : readings;
      if (shown === undefined || peer === 'f32') continue;
      if (
        opKind === ts.SyntaxKind.SlashToken &&
        !typedOther &&
        e.op === 'varref' &&
        kindlessDeclaration(resolve(e.name)) !== undefined
      ) {
        holdReadings(site, n, readings, typeKey(e.type) === 'u32');
        continue;
      }
      retractKindlessRefusal(e);
      refuseTwoReadings(sourceFile, diagnostics, {
        node: n,
        operation: node,
        operator: node.operatorToken.getText(sourceFile),
        readings: shown,
        ...(typedOther && otherType === 'u32' ? { peer: 'u32' as const } : {}),
        target: false,
      });
      return undefined;
    }
  }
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
    if ((arith === '/' || arith === '%') && divisorIsZero(right, scope)) {
      retractKindlessRefusal(left);
      retractKindlessRefusal(right);
      noteZeroDivision(node);
      pushDiag(
        diagnostics,
        sourceFile,
        node.right,
        `Division by zero: "${node.right.getText(sourceFile)}" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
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
      const origin = (e: Expr, n: ts.Expression) => {
        if (statesType(n)) return 'typed';
        if (kindlessSource(n)) return 'kindless';
        const ir = kindlessOrigin(e, resolve, sourceFile);
        if (ir !== 'typed' || intElem(e.type) === undefined || e.type.kind !== 'scalar') return ir;
        return provenTyped(n) ? 'typed' : 'kindless';
      };
      const [lo, ro] = [origin(left, node.left), origin(right, node.right)];
      if (lo !== 'typed' && ro !== 'typed' && (lo === 'kindless' || ro === 'kindless')) {
        const text = (n: ts.Expression): string => {
          const inner = ts.isParenthesizedExpression(n) ? n.expression : n;
          return inner.getText(sourceFile).replace(/\s+/g, ' ');
        };
        const shown = (n: ts.Expression, origin: string): string =>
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
        return refuseF32OutOfRange(
          { op: 'binop', type: broadcast, bop: arith, a: left, b: right },
          node,
          sourceFile,
          scope,
          diagnostics,
        );
      }
      const widened = f64WidenResultType(left.type, right.type, arith);
      if (widened) return { op: 'binop', type: widened, bop: arith, a: left, b: right };
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        numericMismatch(node.operatorToken.getText(sourceFile), left.type, right.type),
        TS_CODES.TYPE_MISMATCH,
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
    return refuseF32OutOfRange(sum, node, sourceFile, scope, diagnostics);
  }
  if (node.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskToken) {
    if (typeKey(left.type) !== typeKey(right.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Type mismatch: cannot ** ${authorTypeText(left.type)} and ${authorTypeText(right.type)}. ` +
          '** is pow(a, b), which takes two values of one type; ' +
          'splat the exponent, e.g. v ** vec3(2.).',
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (!isFloatPowOperand(left.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Cannot ** ${authorTypeText(left.type)}. ** is pow(a, b), which takes floating-point ` +
          'values only; cast first, e.g. f32(a) ** f32(b).',
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    const call: Expr & { op: 'call' } = {
      op: 'call',
      type: left.type,
      fn: 'pow',
      args: [left, right],
    };
    if (refuseConstCall(call, '**', node, sourceFile, scope, diagnostics)) return undefined;
    return call;
  }
  const bit = bitwiseOperator(node.operatorToken.kind);
  if (bit !== undefined) {
    {
      const [l0, r0] = [left, right];
      left = integerOperand(left, node.left);
      right = integerOperand(right, node.right);
      if (left !== l0 || right !== r0) [left, right] = pair(left, right, node.left, node.right);
    }
    const isShift = bit === '<<' || bit === '>>';
    if (isShift) {
      const amount = constShiftAmountOutOfRange(right, scope);
      if (amount !== undefined) {
        retractKindlessRefusal(right);
        pushDiag(
          diagnostics,
          sourceFile,
          node.right,
          shiftAmountMessage(amount),
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
    }
    if (isShift) {
      left = bitOperandLeaf(left, node.left, scope);
      right = bitOperandLeaf(right, node.right, scope);
      const [l, r] = [left, right];
      const writtenTarget = noKindOperand(l, node.left);
      const lv =
        writtenTarget && !isKindlessBitwise(l) ? foldNumericLit(abstractLiteralOf(l) ?? l) : l;
      const targetT =
        lv.op === 'lit' && typeof lv.value === 'number' && lv.value > 2147483647 ? u32T : i32T;
      left = softDemands(() => retargetIntLitCtx(l, node.left, targetT));
      right = softDemands(() => retargetIntLitCtx(r, node.right, u32T));
      if (writtenTarget && noKindOperand(r, node.right) && laneCount(left.type) === 1) {
        const tree: Expr = { op: 'binop', type: targetT, bop: bit, a: left, b: right };
        if (foldKindless(tree) !== undefined) {
          return foldKindlessOrRefuse(tree, node, sourceFile, diagnostics);
        }
      }
      const amountKind = intElem(right.type);
      if (amountKind === undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          node.right,
          `Bitwise "${bit}" needs an i32 or u32 shift amount, got ${authorTypeText(right.type)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      const targetKind = intElem(left.type);
      if (targetKind === undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          node.left,
          `Bitwise "${bit}" needs an i32 or u32 target, got ${authorTypeText(left.type)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      const lanes = laneCount(left.type);
      if (lanes !== laneCount(right.type)) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `Bitwise "${bit}" shifts ${authorTypeText(left.type)} by ${authorTypeText(right.type)}: a shift amount ` +
            `has the width of its target. Splat it, e.g. ${authorTypeText(left.type)} << vec${String(lanes)}u(n).`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      const folded = foldNumericLit(right);
      const amountT: ShaderType = lanes === 1 ? u32T : { kind: 'vec', n: lanes, elem: 'u32' };
      const amount: Expr =
        folded.op === 'lit' && typeof folded.value === 'number' && Number.isInteger(folded.value)
          ? { op: 'lit', type: u32T, value: folded.value }
          : amountKind === 'i32'
            ? lanes === 1
              ? { op: 'call', type: u32T, fn: 'u32', args: [right] }
              : { op: 'construct', type: amountT, args: [right] }
            : right;
      const shifted: Expr = { op: 'binop', type: left.type, bop: bit, a: left, b: amount };
      if (!writtenTarget || lanes !== 1) return shifted;
      return foldKindlessOrRefuse(shifted, node, sourceFile, diagnostics);
    }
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
    const noKind = (e: Expr, n: ts.Expression, peerKindless: boolean): boolean =>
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
    noteDemand(left, intElem(right.type) === undefined ? kindless(right) : right.type);
    noteDemand(right, intElem(left.type) === undefined ? kindless(left) : left.type);
    const float = [left.type, right.type].find(isFloatBitOperand);
    if (float !== undefined && !(scope.atModuleConstant() && isWholeF32Pair(left, right, scope))) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        bitwiseFloatMessage(bit, float),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (typeKey(left.type) !== typeKey(right.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        numericMismatch('bitwise', left.type, right.type),
        TS_CODES.TYPE_MISMATCH,
      );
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
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        numericMismatch('compare', left.type, right.type),
        TS_CODES.TYPE_MISMATCH,
      );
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
  if (node.operatorToken.kind === ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken) {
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

function intElem(t: ShaderType): 'i32' | 'u32' | undefined {
  const k = t.kind === 'vec' ? t.elem : typeKey(t);
  return k === 'i32' || k === 'u32' ? k : undefined;
}

function laneCount(t: ShaderType): 1 | 2 | 3 | 4 {
  return t.kind === 'vec' ? t.n : 1;
}

function isFloatPowOperand(t: ShaderType): boolean {
  if (t.kind === 'vec') return t.elem === 'f32';
  return typeKey(t) === 'f32';
}

function isWholeF32Pair(a: Expr, b: Expr, scope: LoweringScope): boolean {
  return [a, b].every((e) => {
    if (typeKey(e.type) !== 'f32') return false;
    const v = foldConstNumber(e, scope);
    return v !== undefined && Number.isInteger(v);
  });
}

export function exprType(expr: Expr): ShaderType {
  return expr.type;
}

function keyLiteral(
  node: ts.StringLiteralLike,
  t: ShaderType,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const keys = keysOf(t)!;
  const id = keys.indexOf(node.text);
  if (id < 0) {
    const p = node.parent;
    const at =
      ts.isBinaryExpression(p) && isEqualityOperator(p.operatorToken.kind) ? p : placeOf(node);
    pushDiag(
      diagnostics,
      sourceFile,
      at,
      `${JSON.stringify(node.text)} is not a member of ${keyTypeText(keys)}, so it has no id ` +
        `there. Write one of the members.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'lit', type: t, value: id };
}

export const skipParens = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? skipParens(e.expression) : e;

function isEqualityOperator(kind: ts.SyntaxKind): boolean {
  switch (kind) {
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken:
      return true;
    default:
      return false;
  }
}

function refuseKeyOperands(
  node: ts.BinaryExpression,
  a: ShaderType,
  b: ShaderType,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const ka = keysOf(a);
  const kb = keysOf(b);
  if (ka === undefined && kb === undefined) return false;
  const op = node.operatorToken.getText(sourceFile);
  if (!isEqualityOperator(node.operatorToken.kind)) {
    const keys = (ka ?? kb)!;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A value of ${keyTypeText(keys)} is one of its members, and "${op}" has nothing to do ` +
        `with one: compare it with === or !==, or switch over it.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return true;
  }
  if (ka !== undefined && kb !== undefined && sameKeys(ka, kb)) return false;
  const text = (t: ShaderType): string => {
    const k = keysOf(t);
    return k === undefined ? authorTypeText(t) : keyTypeText(k);
  };
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${op}" compares ${text(a)} with ${text(b)}, and the two have no value in common. ` +
      `Compare a key with a member of its own union.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return true;
}

const isNumberLiteral = (e: ts.Expression): boolean =>
  ts.isNumericLiteral(e) ||
  (ts.isPrefixUnaryExpression(e) && ts.isNumericLiteral(skipParens(e.operand)));

function keysDisagree(want: ShaderType | undefined, got: ShaderType): boolean {
  if (want === undefined || typeKey(want) !== 'u32' || typeKey(got) !== 'u32') return false;
  const kw = keysOf(want);
  const kg = keysOf(got);
  if (kw === undefined && kg === undefined) return false;
  return kw === undefined || kg === undefined || !sameKeys(kw, kg);
}

function keyMismatchSentence(text: string, want: ShaderType, got: ShaderType | undefined): string {
  const kw = keysOf(want);
  const kg = got === undefined ? undefined : keysOf(got);
  const gotText =
    kg !== undefined ? keyTypeText(kg) : got !== undefined ? authorTypeText(got) : 'a number';
  if (kw !== undefined) {
    return (
      `"${text}" is ${gotText}, and a place of ${keyTypeText(kw)} holds one of its members. ` +
      `Write a member as a string.`
    );
  }
  return (
    `"${text}" is ${gotText}, a key and not a number, and this place is ` +
    `${authorTypeText(want)}. Compare it with a member, or switch over it.`
  );
}
