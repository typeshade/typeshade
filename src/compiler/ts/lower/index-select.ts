import { selectArmRefusal } from './expression-call/select-arm-refusal.js';
import { refuseUnionUse } from '../union/read.js';
import { inferredOfExpr, markInferredRead, softDemands } from '../use-inference.js';
import { markCarriedRead } from '../abstract-const.js';
import { noteIntegerContext } from '../abstract-const.js';
import {
  logicalTypeKey as typeKey,
  absentLiteral,
  optionalInner,
  optionalAbsence,
  optionalT,
  type Absence,
  presentOf,
} from '../optional.js';
import { retargetChoiceArm } from '../numeric.js';
import type {
  ConditionalExpression,
  ElementAccessExpression,
  Expression,
  Node,
  SourceFile,
} from 'typescript/ast';
import { isNumericLiteral, isStringLiteral } from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { f64T, i32T } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { integerQuotientAt, retargetIntLit, retypeKindlessDeclared } from '../lit-coerce.js';
import {
  continuesOptionalChain,
  convertOptional,
  lowerOptionalInitializer,
  lowerOptionalChain,
  optionalConditionSentence,
  refuseOptionalUse,
} from './optional-values.js';
import { refuseBareAtomic } from './atomics.js';
import { refuseLiteralPastPeer } from './refuse-numeric-mismatch.js';
import {
  keyTypeText,
  keysOf,
  numericDomainOf,
  recordKeyText,
  recordOf,
  sameKeys,
} from '../key-types.js';
import { foldConstValue } from '../loop-bound/fold-const.js';
import { foldIndexConst } from '../index-bound.js';
import { vectorCtorType } from './expression-call/vector-ctor.js';
import { widenToDouble } from '../widen-to-double.js';
import { carriedOf } from '../inferred-origin.js';

export function lowerIndex(
  node: ElementAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.questionDotToken !== undefined || continuesOptionalChain(node.expression)) {
    return lowerOptionalChain(node, sourceFile, scope, diagnostics, () =>
      lowerIndexOf(node, sourceFile, scope, diagnostics),
    );
  }
  return lowerIndexOf(node, sourceFile, scope, diagnostics);
}

function lowerIndexOf(
  node: ElementAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const base = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
  if (!base || !node.argumentExpression) return undefined;
  if (refuseOptionalUse(base, node.expression, sourceFile, diagnostics)) return undefined;
  if (refuseUnionUse(base, node.expression, sourceFile, scope, diagnostics)) return undefined;
  const rec = recordOf(base.type);
  if (rec !== undefined && rec.numeric !== true && isNumericLiteral(node.argumentExpression)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A Record is indexed by one of its keys, ${keyTypeText(rec.keys)}, and ` +
        `"${node.argumentExpression.text}" is a number.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const arg = node.argumentExpression;
  let idx: Expr | undefined =
    rec?.numeric === true && isStringLiteral(arg) && rec.keys.includes(arg.text)
      ? { op: 'lit', type: i32T, value: Number(arg.text) }
      : scope.lower.expression(arg, sourceFile, scope, diagnostics, rec?.key);
  if (!idx) return undefined;
  if (rec?.numeric === true) {
    const folded = foldConstValue(idx, scope);
    const values = typeof folded === 'number' ? [folded] : numericDomainOf(idx.type);
    if (values === undefined || values.some((v) => !rec.keys.includes(String(v)))) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `A numeric Record is indexed by one of its keys, ${recordKeyText(rec)}, and "${arg.getText(sourceFile)}" is ${values === undefined ? authorTypeText(idx.type) : values.join(' | ')}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  if (rec !== undefined && rec.numeric !== true) {
    const k = keysOf(idx.type);
    if (k === undefined || !sameKeys(k, rec.keys)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `A Record is indexed by one of its keys, ${keyTypeText(rec.keys)}, and ` +
          `"${node.argumentExpression.getText(sourceFile)}" is ${
            k === undefined ? authorTypeText(idx.type) : keyTypeText(k)
          }.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'index', type: (base.type as { elem: ShaderType }).elem, base, idx };
  }
  noteIntegerContext(node.argumentExpression, 'i32', true);
  idx = retypeKindlessDeclared(idx, i32T) ?? integerQuotientAt(idx, i32T, true) ?? idx;
  idx = softDemands(() => retargetIntLit(idx!, node.argumentExpression, i32T));
  const ik = typeKey(idx.type);
  if (ik !== 'i32' && ik !== 'u32') {
    pushDiag(diagnostics, sourceFile, node, 'Index must be i32 or u32.', TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  const elem = indexElem(base.type);
  if (!elem) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Cannot index ${authorTypeText(base.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (refuseBareAtomic(elem, node, sourceFile, scope, diagnostics)) return undefined;
  const bound = indexBound(base.type);
  const i = foldIndexConst(idx, scope);
  if (i !== undefined && (!Number.isInteger(i) || i < 0 || (bound !== undefined && i >= bound))) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      bound === undefined
        ? `Index ${i} is out of range: an index cannot be negative.`
        : `Index ${i} is out of range for length ${bound}.`,
      TS_CODES.INDEX_OOB,
    );
    return undefined;
  }
  const list = inferredOfExpr(base);
  const read: Expr = { op: 'index', type: elem, base, idx };
  if (list?.list === undefined) return read;
  return markInferredRead(markCarriedRead(read, node, carriedOf(undefined, list)), node, list);
}

export function lowerSelect(
  node: ConditionalExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const optional = optionalConditionSentence(node.condition, scope, sourceFile);
  if (optional !== undefined) {
    pushDiag(diagnostics, sourceFile, node.condition, optional, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  const cond = scope.lower.expression(node.condition, sourceFile, scope, diagnostics);
  const trueSetup: Stmt[] = [];
  const falseSetup: Stmt[] = [];
  const capture = (setup: Stmt[], work: () => Expr | undefined): Expr | undefined => {
    const mark = scope.hoistMark();
    const value = work();
    setup.push(...scope.takeHoisted(mark));
    return value;
  };
  const trueAbsent = absentLiteral(node.whenTrue);
  const falseAbsent = absentLiteral(node.whenFalse);
  const readArm = (arm: Expression, context?: ShaderType): Expr | undefined =>
    context === undefined
      ? (lowerOptionalInitializer(arm, sourceFile, scope) ??
        scope.lower.expression(arm, sourceFile, scope, diagnostics))
      : scope.lower.expression(arm, sourceFile, scope, diagnostics, context);
  let ifTrue =
    contextual === undefined && trueAbsent !== undefined
      ? undefined
      : capture(trueSetup, () => readArm(node.whenTrue, contextual));
  let ifFalse =
    contextual === undefined && falseAbsent !== undefined
      ? undefined
      : capture(falseSetup, () => readArm(node.whenFalse, contextual));
  if (contextual === undefined) {
    const inner =
      optionalInner(ifTrue?.type) ?? ifTrue?.type ?? optionalInner(ifFalse?.type) ?? ifFalse?.type;
    const mask =
      (trueAbsent ?? optionalAbsence(ifTrue?.type) ?? 0) |
      (falseAbsent ?? optionalAbsence(ifFalse?.type) ?? 0);
    if (inner !== undefined && mask !== 0) {
      const target = optionalT(inner, mask as Absence);
      const fit = (v: Expr | undefined, arm: Expression): Expr | undefined => {
        if (v === undefined)
          return scope.lower.expression(arm, sourceFile, scope, diagnostics, target);
        if (optionalInner(v.type) !== undefined)
          return convertOptional(v, target, arm, sourceFile, scope, diagnostics);
        return typeKey(v.type) === typeKey(inner) ? presentOf(target, v) : v;
      };
      ifTrue = capture(trueSetup, () => fit(ifTrue, node.whenTrue));
      ifFalse = capture(falseSetup, () => fit(ifFalse, node.whenFalse));
    }
  }
  if (!cond || !ifTrue || !ifFalse) return undefined;
  if (typeKey(cond.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.condition,
      'Ternary condition must be bool.',
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  ifTrue = retargetChoiceArm(ifTrue, node.whenTrue, ifFalse.type);
  ifFalse = retargetChoiceArm(ifFalse, node.whenFalse, ifTrue.type);
  if (typeKey(ifTrue.type) !== typeKey(ifFalse.type)) {
    if (
      refuseLiteralPastPeer(ifTrue, node.whenTrue, ifFalse, node.whenFalse, sourceFile, diagnostics)
    )
      return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Ternary arm type mismatch: ${authorTypeText(ifTrue.type)} vs ${authorTypeText(ifFalse.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const refusal = selectArmRefusal(ifTrue.type, scope, 'A ternary');
  if (refusal !== undefined) {
    pushDiag(diagnostics, sourceFile, node, refusal, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  return scope.selectWithSetup(cond, ifTrue, ifFalse, trueSetup, falseSetup);
}

export function matVecMul(left: Expr, right: Expr): Expr | undefined {
  const lt = left.type;
  const rt = right.type;
  const mul = (type: ShaderType, a = left, b = right): Expr => ({
    op: 'binop',
    type,
    bop: '*',
    a,
    b,
  });
  if (lt.kind === 'mat' && rt.kind === 'mat') {
    return lt.elem === rt.elem && lt.cols === rt.rows
      ? mul({ kind: 'mat', cols: rt.cols, rows: lt.rows, elem: lt.elem })
      : undefined;
  }
  if (lt.kind === 'mat') {
    const v = lanesOf(rt);
    if (v?.elem === lt.elem && v.n === lt.cols) return mul(vectorCtorType(lt.rows, lt.elem));
    const s = matrixScalar(right, lt.elem);
    return s && mul(lt, left, s);
  }
  if (rt.kind === 'mat') {
    const v = lanesOf(lt);
    if (v?.elem === rt.elem && v.n === rt.rows) return mul(vectorCtorType(rt.cols, rt.elem));
    const s = matrixScalar(left, rt.elem);
    return s && mul(rt, s, right);
  }
  return undefined;
}

function lanesOf(t: ShaderType): { readonly n: number; readonly elem: string } | undefined {
  if (t.kind === 'vec') return t;
  return t.kind === 'vec64' ? { n: t.n, elem: 'f64' } : undefined;
}

function matrixScalar(scalar: Expr, elem: 'f32' | 'f64'): Expr | undefined {
  const lane = elem === 'f64' ? widenToDouble(scalar) : scalar;
  return typeKey(lane.type) === elem ? lane : undefined;
}

function indexElem(t: ShaderType): ShaderType | undefined {
  if (t.kind === 'array') return t.elem;
  if (t.kind === 'vec') return { kind: 'scalar', scalar: t.elem };
  if (t.kind === 'vec64') return f64T;
  if (t.kind === 'mat') return vectorCtorType(t.rows, t.elem);
  return undefined;
}

function indexBound(t: ShaderType): number | undefined {
  if (t.kind === 'array') return t.size;
  if (t.kind === 'vec' || t.kind === 'vec64') return t.n;
  if (t.kind === 'mat') return t.cols;
  return undefined;
}

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
