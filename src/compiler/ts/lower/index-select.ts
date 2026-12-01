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
import ts from 'typescript';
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
import {
  keyTypeText,
  keysOf,
  numericDomainOf,
  recordKeyText,
  recordOf,
  sameKeys,
} from '../key-types.js';
import { foldConstValue } from '../loop-bound.js';
import { foldIndexConst } from '../index-bound.js';
import { carriedOf } from '../inferred-origin.js';

export function lowerIndex(
  node: ts.ElementAccessExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  // `o?.[i]` reads an element of a present `o` (Rule 7.10, change 0088).
  if (node.questionDotToken !== undefined || continuesOptionalChain(node.expression)) {
    return lowerOptionalChain(node, sourceFile, scope, diagnostics, () =>
      lowerIndexOf(node, sourceFile, scope, diagnostics),
    );
  }
  return lowerIndexOf(node, sourceFile, scope, diagnostics);
}

function lowerIndexOf(
  node: ts.ElementAccessExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const base = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
  if (!base || !node.argumentExpression) return undefined;
  if (refuseOptionalUse(base, node.expression, sourceFile, diagnostics)) return undefined;
  // A Record is indexed by a value of its key type, a member written as a string included,
  // and by nothing else (change 0081).
  const rec = recordOf(base.type);
  // A number there is refused on the whole access, where TypeScript reports TS7053.
  if (rec !== undefined && rec.numeric !== true && ts.isNumericLiteral(node.argumentExpression)) {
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
  // Numeric object keys have the same spelling as their member values in TypeScript.
  const arg = node.argumentExpression;
  let idx: Expr | undefined =
    rec?.numeric === true && ts.isStringLiteral(arg) && rec.keys.includes(arg.text)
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
  // An index takes either integer type (change 0134): a `/` it reads names the other reads' type.
  noteIntegerContext(node.argumentExpression, 'i32', true);
  // An index asks for an integer of no kind of a value its uses decide (change 0134 item 1).
  // An index states an integer type: a tree of written integers, or a quotient over a binding
  // that holds one, is read as a declaration of that type reads it (issue 1261, Amendment A4).
  idx = retypeKindlessDeclared(idx, i32T) ?? integerQuotientAt(idx, i32T, true) ?? idx;
  idx = softDemands(() => retargetIntLit(idx!, node.argumentExpression, i32T));
  const ik = typeKey(idx.type);
  if (ik !== 'i32' && ik !== 'u32') {
    pushDiag(diagnostics, sourceFile, node, 'Index must be i32 or u32.', TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  // An emulated-double vector has no runtime component addressing: it is a pair of hi/lo
  // PLANES after the fp64 pass, so lane i is a swizzle of both planes (`laneSwizzle`) and a
  // dynamic index would have to swizzle by a value, which neither target spells. A constant
  // index is exactly a swizzle, so it lowers to the `member` the pass already handles; a
  // dynamic one is refused with the spelling that works (#151 F64-04).
  if (base.type.kind === 'vec64') {
    if (idx.op !== 'lit' || typeof idx.value !== 'number' || !Number.isInteger(idx.value)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `A ${authorTypeText(base.type)} is indexed by a constant lane, since an emulated double is a ` +
          `pair of hi/lo planes and a lane of it is a swizzle of both; write v.x, v.y or a ` +
          `whole-number index.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    const i = idx.value;
    if (i < 0 || i >= base.type.n) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Index ${i} is out of range for length ${base.type.n}.`,
        TS_CODES.INDEX_OOB,
      );
      return undefined;
    }
    return { op: 'member', type: f64T, base, field: 'xyzw'[i]! };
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
  node: ts.ConditionalExpression,
  sourceFile: ts.SourceFile,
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
  // Both arms sit in the ternary's own position, so both take its context (#8 A11). A
  // `return c ? { … } : { … }` in a function declared `A` is two object literals in a
  // declared position, not two literals in none; without this each fell through to the
  // unique-struct fallback and was refused twice over.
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
  const readArm = (arm: ts.Expression, context?: ShaderType): Expr | undefined =>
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
      const fit = (v: Expr | undefined, arm: ts.Expression): Expr | undefined => {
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
  ifTrue = retargetIntLit(ifTrue, node.whenTrue, ifFalse.type);
  ifFalse = retargetIntLit(ifFalse, node.whenFalse, ifTrue.type);
  if (typeKey(ifTrue.type) !== typeKey(ifFalse.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Ternary arm type mismatch: ${authorTypeText(ifTrue.type)} vs ${authorTypeText(ifFalse.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return scope.selectWithSetup(cond, ifTrue, ifFalse, trueSetup, falseSetup);
}

/** The products one of whose operands is a matrix, typed per wgsl.txt:9960-9995 — the same
 *  table `binResultType` applies in the fn() EDSL, which is why the shapes are spelled once
 *  here and the result types agree with it by inspection:
 *
 *    matKxR * matCxK -> matCxR     the shared dimension cancels
 *    matCxR * vecC   -> vecR       the vector is a column
 *    vecR   * matCxR -> vecC       the vector is a row
 *    m * s, s * m    -> m          component-wise scaling, either side
 *
 *  A pair whose dimensions do not meet returns undefined and falls through to the ordinary
 *  numeric mismatch, which names both types. */
export function matVecMul(left: Expr, right: Expr): Expr | undefined {
  const lt = left.type;
  const rt = right.type;
  const mul = (type: ShaderType): Expr => ({ op: 'binop', type, bop: '*', a: left, b: right });
  if (lt.kind === 'mat' && rt.kind === 'mat' && lt.elem === rt.elem && lt.cols === rt.rows) {
    return mul({ kind: 'mat', cols: rt.cols, rows: lt.rows, elem: lt.elem });
  }
  if (lt.kind === 'mat' && rt.kind === 'vec' && lt.elem === rt.elem && lt.cols === rt.n) {
    return mul({ kind: 'vec', n: lt.rows, elem: rt.elem });
  }
  if (lt.kind === 'vec' && rt.kind === 'mat' && lt.elem === rt.elem && rt.rows === lt.n) {
    return mul({ kind: 'vec', n: rt.cols, elem: lt.elem });
  }
  // The emulated-double forms the fp64 pass has a body for: square against square, and
  // square against a vec64 of the same width.
  if (lt.kind === 'mat' && lt.elem === 'f64' && rt.kind === 'vec64' && lt.cols === rt.n) {
    return mul(rt);
  }
  // Component-wise scaling by a scalar of the matrix's own element kind, either side.
  // Component-wise scaling by a scalar of the matrix's own element kind, either side. NOT
  // offered for the emulated-double matrices: `binResultType` refuses a scalar beside a
  // mat64 and the fp64 pass has a body only for matmul, matvec and transpose, so admitting
  // `s * m64` here emitted `(s * m)` on a DF64Mat3, which Tint answers with "no matching
  // overload for operator * (vec2<f32>, DF64Mat3)" (#149 review).
  if (lt.kind === 'mat' && lt.elem === 'f32' && rt.kind === 'scalar' && rt.scalar === 'f32')
    return mul(lt);
  if (lt.kind === 'scalar' && lt.scalar === 'f32' && rt.kind === 'mat' && rt.elem === 'f32')
    return mul(rt);
  return undefined;
}

function indexElem(t: ShaderType): ShaderType | undefined {
  if (t.kind === 'array') return t.elem;
  if (t.kind === 'vec') return { kind: 'scalar', scalar: t.elem };
  // Both targets are column-major, so `m[j]` is COLUMN j, which has `rows` components —
  // not `cols`. The two agree only on a square matrix, which is why this was invisible
  // while mat4x4 was the only float matrix.
  if (t.kind === 'mat' && t.elem === 'f32') return { kind: 'vec', n: t.rows, elem: 'f32' };
  return undefined;
}

function indexBound(t: ShaderType): number | undefined {
  if (t.kind === 'array') return t.size;
  if (t.kind === 'vec') return t.n;
  // The number of COLUMNS is how many indices a matrix has.
  if (t.kind === 'mat') return t.cols;
  return undefined;
}

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
