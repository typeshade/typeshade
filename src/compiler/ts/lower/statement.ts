// Implements: Rule 7.4, Rule 7.10 (docs/language-design.md; traced in reqs/).

import {
  decidedType,
  inferenceConflict,
  inferredOfExpr,
  keyOf,
  noteCallerDecided,
  readsUndecided,
  noteIntegerUse,
  noteStoredType,
  useInferenceActive,
  type InferredValue,
} from '../use-inference.js';
import {
  abstractConstFor,
  abstractLiteralOf,
  abstractTreeOf,
  carriedBy,
  hasNoWrittenResult,
  markCarriedRead,
  noteAbstractDivision,
  noteWrittenDivision,
  noteZeroDivision,
  noteCarriedReturn,
  originOf,
  withReadTypes,
  noteIntegerRead,
  declarationWithType,
  kindlessSource,
  assignedReadings,
  declaredWithoutType,
  provenTyped,
  refuseTwoReadings,
  twoReadingsOf,
} from '../abstract-const.js';
import type { Carried, AbstractConst } from '../abstract-const/types.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { takesIntLiteral, writtenIntegerTree, writtenTypeOf } from './written-type.js';
import { listValueOf } from './expression-array/list-values.js';
import { foldIndexConst } from '../index-bound.js';
import ts from 'typescript';
import { isNewObject } from '../new-object.js';
import { copyOfObject, secondNameOf } from './second-name.js';
import type { BinOp, Expr, Stmt } from '../../../core/ir/nodes.js';
import { f32T, isF64, isVec, isVec64, u32T, type ShaderType } from '../../../core/ir/types.js';
import { resolveMathConst } from '../math-alias.js';
import { mathDeclarationOf, type MathDeclaration } from '../math-binding.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  LoweringScope,
  refusedDeclarationsOf,
  authorTypeText,
  irNameOf,
  type Binding,
  writtenText,
} from '../context.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { parseSwizzle } from '../swizzle.js';
import { emittedMemberName, staticThisClass } from '../class-names.js';
import { refuseAtomicDeclaration } from './atomics.js';
import { refuseRuntimeArrayLocal, runtimeArrayWithin } from './runtime-array.js';
import { lowerBarrierStatement } from './barriers.js';
import { refuseOperatorKind } from './operator-kinds.js';
import { lowerMutatingCall } from './class-methods/mutating.js';
import { lowerChainPrelude } from './chains.js';
import {
  checkFieldAccess,
  destructuredGetter,
  finishAccessorWrite,
  lowerAccessorTarget,
  refuseReadonlyWrite,
  visibleField,
  type AccessorTarget,
} from './class-access.js';
import { lowerUserCall } from './expression-misc.js';
import { localFunctionOf } from './local-functions.js';
import { declaringNode } from './closures.js';
import { isBarrierIntrinsic } from '../../../core/intrinsics.js';
import { recordLoweredExpression } from '../symbols.js';
import {
  absentOf,
  absentLiteral,
  optionalAbsence,
  type Absence,
  isOptional,
  optionalInner,
  optionalT,
  presentOf,
} from '../optional.js';
import {
  lowerNullishAssign,
  convertOptional,
  lowerOptionalInitializer,
  optionalConditionSentence,
  refuseOptionalUse,
} from './optional-values.js';
import {
  broadcastResultType,
  f64WidenResultType,
  numericMismatch,
  retargetLit,
} from '../numeric.js';
import {
  fitsTarget,
  isIntScalar,
  isIntegerQuotient,
  isKindlessBitwise,
  pendingKindlessRefusal,
  retractKindlessRefusal,
  kindlessDeclaration,
  kindlessOrigin,
  statesType,
  markReadingsBinding,
  markReadingsWith,
  readingsOf,
  markKindlessBinding,
  markQuotientBinding,
  intLiteralRangeMessage,
  retargetDeclaredIntLit,
  retargetIntLitCtx,
  reportIntLitRange,
  shiftAmountMessage,
} from '../lit-coerce.js';
import { lowerExpression } from './expression.js';
import { lowerCall } from './expression-call.js';
import {
  lowerArrayLiteral,
  lowerInferredBindingArray,
  refuseListSpread,
} from './expression-array.js';
import { lowerUntypedList } from './expression-array/untyped-list.js';
import { lowerFor, lowerForOf, lowerUpdate, lowerWhile, mainReadTypes } from './control.js';
import { lowerSwitch } from './control/switch.js';
import { refusedBySemantics } from '../semantic.js';
import { withSpan } from '../span.js';
import { localNumericInference } from '../local-numeric-inference.js';
import { foldNumericLit } from '../lit-coerce.js';
import { constShiftAmountOutOfRange, foldConstComponents, foldConstValue } from '../loop-bound.js';
import { TS_CODES } from '../codes.js';
import { unknownNameSentence } from '../unknown-names.js';
import { publicFieldNames } from './expression-prop.js';
import { pushDiag } from './push-diag.js';
import { unwrapParens } from './statement/roots.js';
import { truncate } from './statement/truncate.js';
import { lowerLValue } from './statement/lvalue.js';
import { isComposite } from './statement/composite.js';
import { carriedOf } from '../inferred-origin.js';

function undecidedTarget(
  left: ts.Expression,
  scope: LoweringScope,
  target?: Expr,
): InferredValue | undefined {
  const inner = ts.isParenthesizedExpression(left) ? left.expression : left;
  const value = ts.isIdentifier(inner)
    ? (scope.resolve(inner.text)?.inferred ?? inferredOfExpr(target))
    : inferredOfExpr(target);
  return value !== undefined && value.type === undefined ? value : undefined;
}

function assignOp(kind: ts.SyntaxKind): BinOp | undefined {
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

function bitwiseAssignOp(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.AmpersandEqualsToken:
      return '&';
    case ts.SyntaxKind.BarEqualsToken:
      return '|';
    case ts.SyntaxKind.CaretEqualsToken:
      return '^';
    case ts.SyntaxKind.LessThanLessThanEqualsToken:
      return '<<';
    case ts.SyntaxKind.GreaterThanGreaterThanEqualsToken:
      return '>>';
    default:
      return undefined;
  }
}

export function lowerStatements(
  statements: readonly ts.Statement[],
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const out: Stmt[] = [];
  for (const stmt of statements) {
    const lowered = lowerStatement(stmt, sourceFile, scope, diagnostics);
    if (lowered === undefined) continue;
    if (Array.isArray(lowered)) out.push(...lowered);
    else out.push(lowered);
  }
  return out;
}

export function lowerStatement(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const mark = scope.hoistMark();
  const lowered = scope.withHoisting(true, () =>
    lowerStatementNode(node, sourceFile, scope, diagnostics),
  );
  const hoisted = scope.takeHoisted(mark);
  if (lowered === undefined) {
    for (const s of hoisted) withSpan(s, sourceFile, node);
    return hoisted.length > 0 ? hoisted : undefined;
  }
  const list = Array.isArray(lowered) ? lowered : [lowered];
  for (const s of list) withSpan(s, sourceFile, node);
  for (const s of hoisted) withSpan(s, sourceFile, node);
  if (hoisted.length > 0) return [...hoisted, ...list];
  return Array.isArray(lowered) ? lowered : lowered;
}

function lowerStatementNode(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const whole =
    ts.isExpressionStatement(node) &&
    ts.isCallExpression(node.expression) &&
    node.expression.expression.kind !== ts.SyntaxKind.SuperKeyword
      ? node.expression
      : ts.isReturnStatement(node)
        ? node.expression
        : undefined;
  if (whole !== undefined) {
    const prelude = lowerChainPrelude(whole, sourceFile, scope, diagnostics);
    if (prelude === undefined) return undefined;
    if (prelude !== 'not-a-chain') {
      const rest = lowerStatementKind(node, sourceFile, scope, diagnostics);
      if (rest === undefined) return undefined;
      return [...prelude, ...(Array.isArray(rest) ? rest : [rest])];
    }
  }
  return lowerStatementKind(node, sourceFile, scope, diagnostics);
}

function lowerStatementKind(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  if (ts.isBlock(node)) return lowerBlock(node, sourceFile, scope, diagnostics);
  if (
    ts.isExpressionStatement(node) &&
    ts.isCallExpression(node.expression) &&
    node.expression.expression.kind === ts.SyntaxKind.SuperKeyword
  ) {
    return lowerSuperCall(node.expression, sourceFile, scope, diagnostics);
  }
  if (ts.isReturnStatement(node)) {
    if (!node.expression) {
      const ret = scope.returnType();
      const inner = ret === undefined ? undefined : optionalInner(ret);
      if (ret !== undefined && inner !== undefined) {
        return { s: 'return', expr: absentOf(ret, inner, (n) => scope.structByName(n)) };
      }
      if (
        ret === undefined &&
        scope.inferredReturn() !== undefined &&
        scope.returnsAbsence() !== 0
      ) {
        const deferred: { s: 'return'; expr?: Expr } = { s: 'return' };
        scope.deferAbsentReturn(deferred, 1);
        return deferred;
      }
      return { s: 'return' };
    }
    if (
      scope.returnType() === undefined &&
      scope.inferredReturn() !== undefined &&
      absentLiteral(node.expression) !== undefined
    ) {
      const deferred: { s: 'return'; expr?: Expr } = { s: 'return' };
      scope.deferAbsentReturn(deferred, absentLiteral(node.expression)!);
      return deferred;
    }
    const contextual =
      scope.returnType() ?? entryResultStruct(node.expression, sourceFile, scope, diagnostics);
    if (contextual === null) return undefined;
    let expr = lowerExpression(node.expression, sourceFile, scope, diagnostics, contextual);
    if (expr && scope.inferredReturn() !== undefined && contextual === undefined) {
      const builtin = (callee: string): boolean =>
        scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined;
      const origin = originOf(node.expression, builtin);
      const onMain =
        origin !== undefined && origin.reaches.length > 0
          ? mainReadTypes(origin.reaches, sourceFile)
          : undefined;
      if (onMain !== undefined) {
        const scratch: TsCompilerDiagnostic[] = [];
        const again = withReadTypes(onMain, () =>
          lowerExpression(node.expression!, sourceFile, scope, scratch),
        );
        if (again !== undefined && scratch.length === 0) expr = again;
      }
      const fnNode = scope.ownerNode();
      if (
        expr !== undefined &&
        onMain === undefined &&
        scope.returnType() === undefined &&
        scope.returnsAbsence() === 0 &&
        fnNode !== undefined &&
        !ts.isConstructorDeclaration(fnNode) &&
        !ts.isSetAccessorDeclaration(fnNode) &&
        (writtenIntegerTree(node.expression, scope) || readsUndecided(expr))
      ) {
        noteCallerDecided(sourceFile, fnNode);
      }
    }
    if (!expr) {
      const ret = scope.returnType();
      const inner = optionalInner(ret);
      return inner === undefined
        ? undefined
        : { s: 'return', expr: absentOf(ret!, inner, (n) => scope.structByName(n)) };
    }
    const owner = scope.owner();
    const ownerNode = scope.ownerNode();
    if (
      owner !== undefined &&
      ownerNode !== undefined &&
      (scope.inferredReturn() !== undefined || hasNoWrittenResult(ownerNode, sourceFile))
    ) {
      noteCarriedReturn(
        sourceFile,
        owner.name,
        node.expression,
        (callee) =>
          scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
      );
    }
    if (typeKey(expr.type) === 'void' && expr.op === 'call') {
      return [withSpan({ s: 'call', expr }, sourceFile, node), { s: 'return' }];
    }
    const ret = scope.returnType();
    let fn: ts.Node | undefined = node.parent;
    while (fn !== undefined && !ts.isFunctionLike(fn)) fn = fn.parent;
    if (
      fn !== undefined &&
      ts.isFunctionDeclaration(fn) &&
      hasNoWrittenResult(fn, sourceFile) &&
      ts.getCombinedModifierFlags(fn) & ts.ModifierFlags.Export
    ) {
      const readings =
        readingsOf(expr, (n) => scope.resolveIr(n)) ?? twoReadingsOf(node.expression);
      if (readings !== undefined && pendingKindlessRefusal(expr) === undefined) {
        refuseTwoReadings(sourceFile, diagnostics, {
          node: node.expression,
          operation: node,
          operator: 'return',
          readings,
          target: false,
        });
        return undefined;
      }
    }
    if (!ret) {
      const into = scope.inferredReturn();
      if (into !== undefined) {
        const mask = scope.returnsAbsence() | (optionalAbsence(expr.type) ?? 0);
        const inner = optionalInner(expr.type) ?? expr.type;
        const inferred = mask === 0 ? expr.type : optionalT(inner, mask as Absence);
        (into as { ret: ShaderType }).ret = inferred;
        scope.setReturnType(inferred);
        if (inferred !== expr.type) {
          scope.fillAbsentReturns((absence) =>
            absentOf(inferred, inner, (n) => scope.structByName(n), absence),
          );
          const wrapped = isOptional(expr.type)
            ? convertOptional(expr, inferred, node.expression, sourceFile, scope, diagnostics)
            : presentOf(inferred, expr);
          return wrapped === undefined ? undefined : { s: 'return', expr: wrapped };
        }
      }
      return { s: 'return', expr };
    }
    const retargeted = retargetIntLitCtx(expr, node.expression, ret);
    return {
      s: 'return',
      expr:
        reportIntLitRange(retargeted, node.expression, ret, sourceFile, diagnostics) ?? retargeted,
    };
  }
  if (ts.isIfStatement(node)) return lowerIf(node, sourceFile, scope, diagnostics);
  if (ts.isForStatement(node)) return lowerFor(node, sourceFile, scope, diagnostics);
  if (ts.isWhileStatement(node)) return lowerWhile(node, sourceFile, scope, diagnostics);
  if (ts.isForOfStatement(node)) return lowerForOf(node, sourceFile, scope, diagnostics);
  if (ts.isSwitchStatement(node)) return lowerSwitch(node, sourceFile, scope, diagnostics);
  if (ts.isBreakStatement(node)) {
    if (!scope.inLoop() && !scope.inSwitch()) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'break is only valid inside a loop or switch.',
        TS_CODES.BREAK_OUTSIDE,
      );
      return undefined;
    }
    return { s: 'break' };
  }
  if (ts.isContinueStatement(node)) {
    if (!scope.inLoop()) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'continue is only valid inside a loop.',
        TS_CODES.BREAK_OUTSIDE,
      );
      return undefined;
    }
    return { s: 'continue' };
  }
  if (ts.isVariableStatement(node))
    return lowerVariableStatement(node, sourceFile, scope, diagnostics);
  if (ts.isExpressionStatement(node))
    return lowerExpressionStatement(node, sourceFile, scope, diagnostics);
  if (ts.isFunctionDeclaration(node) && node.body !== undefined) return [];
  if (ts.isDoStatement(node)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `do…while is not supported: the IR has one loop shape, a top-tested "for", and a ` +
        `do…while runs its body before the first test. Write "while (c) { … }" with the ` +
        `body's first pass unrolled above it, or a counted "for".`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (ts.isLabeledStatement(node)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A labelled statement is not supported yet: the IR has no label, so the compiler does ` +
        `not lower "${node.label.text}:". Restructure with a flag, or hoist the inner loop ` +
        `into a function and return from it.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (refusedBySemantics(node)) return undefined;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `Unsupported statement "${truncate(node.getText(sourceFile))}".`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}

function lowerBlock(
  node: ts.Block,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  scope.push();
  try {
    return lowerStatements(node.statements, sourceFile, scope, diagnostics);
  } finally {
    scope.pop();
  }
}

function lowerVariableStatement(
  node: ts.VariableStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  return lowerDeclarationList(node.declarationList, node, sourceFile, scope, diagnostics);
}

export function lowerDeclarationList(
  list: ts.VariableDeclarationList,
  statement: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  declarations: readonly ts.VariableDeclaration[] = list.declarations,
): Stmt | Stmt[] | undefined {
  const isConst = (list.flags & ts.NodeFlags.Const) !== 0;
  const single = declarations.length === 1;
  const results: Stmt[] = [];
  for (const decl of declarations) {
    const one = lowerVariableDeclaration(
      decl,
      isConst,
      sourceFile,
      scope,
      diagnostics,
      single ? statement : decl,
    );
    if (Array.isArray(one)) results.push(...one);
    else if (one) results.push(one);
  }
  if (results.length === 0) return undefined;
  return results.length === 1 ? results[0] : results;
}

function lowerVariableDeclaration(
  decl: ts.VariableDeclaration,
  isConst: boolean,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: ts.Node = decl,
): Stmt | Stmt[] | undefined {
  if (localFunctionOf(decl) !== undefined) return undefined;
  if (decl.initializer !== undefined) {
    const prelude = lowerChainPrelude(decl.initializer, sourceFile, scope, diagnostics);
    if (prelude === undefined) return undefined;
    if (prelude !== 'not-a-chain') {
      const rest = lowerDeclarationKind(decl, isConst, sourceFile, scope, diagnostics, spanNode);
      if (rest === undefined) return undefined;
      return [...prelude, ...(Array.isArray(rest) ? rest : [rest])];
    }
  }
  return lowerDeclarationKind(decl, isConst, sourceFile, scope, diagnostics, spanNode);
}

function builtThisType(
  annotated: ShaderType,
  decl: ts.VariableDeclaration,
  scope: LoweringScope,
): ShaderType {
  const init = decl.initializer !== undefined ? unwrapParens(decl.initializer) : undefined;
  if (
    annotated.kind !== 'struct' ||
    init === undefined ||
    !ts.isNewExpression(init) ||
    init.expression.kind !== ts.SyntaxKind.ThisKeyword
  ) {
    return annotated;
  }
  const lexical = staticThisClass(init.expression)?.name?.text;
  const runsFor = scope.staticClass();
  return lexical === annotated.name && runsFor !== undefined && runsFor !== lexical
    ? { kind: 'struct', name: runsFor }
    : annotated;
}

function redeclaresVar(decl: ts.VariableDeclaration, name: string): boolean {
  const fn = ts.findAncestor(decl.parent, ts.isFunctionLike);
  if (fn === undefined) return false;
  if (fn.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === name)) return true;
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found || node.pos >= decl.pos || ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      ts.isVariableDeclarationList(node.parent) &&
      (node.parent.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(fn, visit);
  return found;
}

function lowerDeclarationKind(
  decl: ts.VariableDeclaration,
  isConst: boolean,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: ts.Node,
): Stmt | Stmt[] | undefined {
  const overMath = mathDeclarationOf(decl, sourceFile);
  if (overMath !== undefined) {
    return lowerMathDeclaration(overMath, decl, sourceFile, scope, diagnostics, spanNode);
  }
  if (ts.isObjectBindingPattern(decl.name) || ts.isArrayBindingPattern(decl.name)) {
    return lowerBindingPattern(decl.name, decl, isConst, sourceFile, scope, diagnostics, spanNode);
  }
  if (!ts.isIdentifier(decl.name)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.name,
      'Destructuring is not supported.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const name = decl.name.text;
  const writtenType = writtenTypeOf(decl, sourceFile);
  const isVar =
    ts.isVariableDeclarationList(decl.parent) &&
    (decl.parent.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0;
  const written = isConst ? 'const' : isVar ? 'var' : 'let';
  if (scope.hasInCurrent(name)) {
    if (isVar && redeclaresVar(decl, name)) return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      decl.name,
      `Duplicate binding "${name}" in this scope.`,
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return undefined;
  }
  let annotated: ShaderType | undefined;
  const writtenConst =
    isConst &&
    writtenType === undefined &&
    decl.initializer !== undefined &&
    abstractTreeOf(decl.initializer) !== undefined;
  let inferredValue: InferredValue | undefined;
  if (writtenType === undefined && !writtenConst) {
    const inferred = localNumericInference(decl, sourceFile);
    annotated = inferred?.type;
    if (inferred?.conflict !== undefined) {
      pushDiag(diagnostics, sourceFile, decl.name, inferred.conflict, TS_CODES.TYPE_MISMATCH);
    }
    const candidate =
      !isConst &&
      decl.initializer !== undefined &&
      writtenIntegerTree(decl.initializer, scope) &&
      useInferenceActive(sourceFile);
    if (candidate && inferred?.conflict === undefined) {
      if (annotated === undefined) {
        const conflict = inferenceConflict(sourceFile, decl);
        if (conflict !== undefined) {
          pushDiag(diagnostics, sourceFile, decl.name, conflict, TS_CODES.TYPE_MISMATCH);
        }
        annotated = decidedType(sourceFile, decl);
      }
      inferredValue = {
        decl,
        key: keyOf(decl),
        name,
        written: writtenText(decl.initializer!).replace(/\s+/g, ' '),
        ...(annotated !== undefined ? { type: annotated } : {}),
      };
    }
  }
  if (writtenType) {
    annotated = mapTsTypeToShaderType(writtenType, sourceFile, diagnostics);
    if (!annotated) return undefined;
    if (refuseAtomicDeclaration(annotated, writtenType, sourceFile, diagnostics, 'a local'))
      return undefined;
    if (
      decl.initializer === undefined &&
      refuseRuntimeArrayLocal(
        annotated,
        name,
        undefined,
        writtenType,
        sourceFile,
        diagnostics,
        (n) => scope.structByName(n),
      )
    )
      return undefined;
    annotated = builtThisType(annotated, decl, scope);
  }
  if (!decl.initializer) {
    if (isConst) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl,
        `"const ${name}" requires an initializer.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (!annotated) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl,
        `"${written} ${name}" without an initializer needs a type annotation, e.g. let ` +
          `${name}: f32;`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    const bound = defineLocal(
      name,
      annotated,
      true,
      undefined,
      decl,
      sourceFile,
      scope,
      diagnostics,
    );
    if (!bound) return undefined;
    const absentInner = optionalInner(annotated);
    if (absentInner !== undefined && (optionalAbsence(annotated)! & 1) !== 0) {
      return withSpan(
        {
          s: 'var',
          name: irNameOf(bound),
          type: annotated,
          init: absentOf(annotated, absentInner, (n) => scope.structByName(n)),
        } as Stmt,
        sourceFile,
        spanNode,
      );
    }
    return withSpan(
      { s: 'var', name: irNameOf(bound), type: annotated } as Stmt,
      sourceFile,
      spanNode,
    );
  }
  let init: Expr | undefined;
  if (ts.isArrayLiteralExpression(decl.initializer)) {
    if (refuseListSpread(decl.initializer, sourceFile, scope, diagnostics)) return undefined;
    const head = `${isConst ? 'const' : 'let'} ${name}`;
    init = annotated
      ? lowerArrayLiteral(decl.initializer, annotated, sourceFile, scope, diagnostics)
      : lowerUntypedList(
          decl.initializer,
          { said: `"${written} ${name}"`, head, at: decl },
          {
            sourceFile,
            scope,
            diagnostics,
          },
        );
  } else {
    init =
      annotated === undefined
        ? (lowerOptionalInitializer(decl.initializer, sourceFile, scope) ??
          lowerExpression(decl.initializer, sourceFile, scope, diagnostics, annotated))
        : lowerExpression(decl.initializer, sourceFile, scope, diagnostics, annotated);
  }
  if (!init) return undefined;
  const secondName = secondNameOf(decl, init, annotated, sourceFile, scope, diagnostics);
  if (secondName !== 'none') {
    return secondName === 'bound' && init.op === 'call'
      ? withSpan({ s: 'call', expr: init } as Stmt, sourceFile, decl)
      : undefined;
  }
  const holdsRuntimeArray =
    runtimeArrayWithin(annotated ?? init.type, (n) => scope.structByName(n)) !== undefined;
  if (holdsRuntimeArray) {
    const target = isConst && init.op === 'varref' ? scope.resolveIr(init.name) : undefined;
    if (target !== undefined) {
      try {
        scope.defineAlias(name, target);
      } catch (e) {
        pushDiag(
          diagnostics,
          sourceFile,
          decl.name,
          e instanceof Error ? e.message : String(e),
          TS_CODES.DUPLICATE_SYMBOL,
        );
        return undefined;
      }
      scope.recordDeclaration(sourceFile, decl.name, {
        name,
        kind: 'local',
        type: target.type,
        mutable: false,
      });
      return undefined;
    }
    refuseRuntimeArrayLocal(
      annotated ?? init.type,
      name,
      init.op === 'construct' ? undefined : truncate(decl.initializer.getText(sourceFile)),
      decl.initializer,
      sourceFile,
      diagnostics,
      (n) => scope.structByName(n),
      init.op === 'construct' ? init.args.length : undefined,
    );
    return undefined;
  }
  if (init.type.kind === 'collection') {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.initializer,
      `"${name}" would hold the ${authorTypeText(init.type)} "${truncate(decl.initializer.getText(sourceFile))}", and a Map or a Set is a kernel function's parameter only (change 0080). Read it by its name instead.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (init.type.kind === 'void') {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.initializer,
      `"${truncate(decl.initializer.getText(sourceFile))}" returns nothing, so it cannot initialize "${name}"; call it on its own line.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (annotated) {
    if (init.op === 'lit' && typeof init.value === 'boolean' && typeKey(annotated) === 'bool') {
      init = { op: 'lit', type: annotated, value: init.value };
    } else {
      init = retargetDeclaredIntLit(init, decl.initializer, annotated);
      init = reportIntLitRange(init, decl.initializer, annotated, sourceFile, diagnostics) ?? init;
    }
  }
  if (annotated && typeKey(annotated) !== typeKey(init.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      writtenType === undefined && inferredValue !== undefined
        ? `"${name}" is ${typeKey(annotated) === 'i32' ? 'an' : 'a'} ${typeKey(annotated)} by its ` +
            `uses, and its value "${inferredValue.written ?? ''}" is not one. Write the type, ` +
            `"let ${name}: ${authorTypeText(init.type)} = ${inferredValue.written ?? '...'}", ` +
            `and convert the uses that need ${typeKey(annotated)}.`
        : numericMismatch(`let/const ${name}`, annotated, init.type) +
            scope.inheritanceNote(annotated, init.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const bindingType = annotated ?? init.type;
  const constValue = foldConstValue(init, scope);
  const aliasOf = init.op === 'varref' ? init.name : undefined;
  const bound = defineLocal(
    name,
    bindingType,
    !isConst,
    constValue,
    decl,
    sourceFile,
    scope,
    diagnostics,
    aliasOf,
    decl.name,
    isConst ? foldIndexConst(init, scope) : undefined,
    isConst && writtenType === undefined
      ? abstractConstFor(name, decl.name, decl.initializer)
      : undefined,
    writtenType === undefined
      ? carriedBy(
          isConst ? 'const' : 'let',
          name,
          decl.initializer,
          bindingType,
          (callee) =>
            scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
        )
      : undefined,
    inferredValue ?? listValueOf(init),
  );
  if (!bound) return undefined;
  const refusedQuotient = isIntegerQuotient(init) || pendingKindlessRefusal(init) === 'quotient';
  if (refusedQuotient) markQuotientBinding(bound);
  if (pendingKindlessRefusal(init) === undefined && writtenType === undefined) {
    markReadingsBinding(bound, init, (n) => scope.resolveIr(n));
  }
  if (
    writtenType === undefined &&
    !refusedQuotient &&
    (kindlessOrigin(init, (n) => scope.resolveIr(n), sourceFile) === 'kindless' ||
      (kindlessOrigin(init, (n) => scope.resolveIr(n), sourceFile) !== 'written' &&
        kindlessSource(decl.initializer)))
  ) {
    markKindlessBinding(
      bound,
      `${isConst ? 'const' : 'let'} ${name}: ${typeKey(bound.type)} = ` +
        decl.initializer.getText(sourceFile).replace(/\s+/g, ' '),
    );
  }
  const ir = irNameOf(bound);
  if (isConst) {
    const stmt = withSpan({ s: 'let', name: ir, expr: init } as Stmt, sourceFile, spanNode);
    if (isComposite(bindingType) && decl.initializer && buildsFreshValue(decl.initializer, init)) {
      (bound as { toVar?: () => void }).toVar = (): void => {
        const st = stmt as { s: string; type?: ShaderType; init?: Expr; expr?: Expr };
        if (st.s === 'var') return;
        st.s = 'var';
        st.type = bindingType;
        st.init = st.expr;
        delete st.expr;
        (bound as { mutable: boolean }).mutable = true;
      };
    }
    return stmt;
  }
  return withSpan({ s: 'var', name: ir, type: bindingType, init } as Stmt, sourceFile, spanNode);
}

function buildsFreshValue(init: ts.Expression, lowered: Expr): boolean {
  return lowered.op === 'construct' || isNewObject(init, init.getSourceFile());
}

function lowerSuperCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const self = scope.resolve('this');
  if (!self) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      '"super(...)" belongs in a constructor; there is no object being built here.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const sup = scope.superCtor();
  if (sup === undefined) {
    if (node.arguments.length === 0) return [];
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      '"super(...)" passes arguments to a base constructor, and nothing this class extends ' +
        'declares one. Assign the fields here instead.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const decl = scope.resolveCallee(sup.fn);
  if (!decl) {
    if (scope.declarationRefused(sup.fn)) return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"super(...)" calls "${sup.fn}", which this module does not emit.`,
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  const call = lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown: 'super' });
  if (!call) return undefined;
  const ir = scope.defineTemp('_sup', sup.type);
  const out: Stmt[] = [{ s: 'let', name: ir, expr: call }];
  const base: Expr = { op: 'varref', type: sup.type, name: ir };
  const selfExpr: Expr =
    self.kind === 'param'
      ? { op: 'param', type: self.type, name: irNameOf(self) }
      : { op: 'varref', type: self.type, name: irNameOf(self) };
  for (const f of sup.fields) {
    out.push({
      s: 'assign',
      target: { op: 'member', type: f.type, base: selfExpr, field: f.name },
      expr: { op: 'member', type: f.type, base, field: f.name },
    });
  }
  out.push(...scope.takeAfterSuper());
  return out;
}

function lowerMathDeclaration(
  made: MathDeclaration,
  decl: ts.VariableDeclaration,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: ts.Node,
): Stmt[] | undefined {
  if (made.refusals.length > 0) {
    diagnostics.push(...made.refusals);
    for (const name of made.names) refusedDeclarationsOf(scope.calleeTable()).add(name);
    return undefined;
  }
  if (made.isConst) return [];
  const out: Stmt[] = [];
  for (const { name, member } of made.bound) {
    const value = resolveMathConst(member);
    if (value === undefined) continue;
    const bound = defineLocal(
      name.text,
      f32T,
      true,
      undefined,
      decl,
      sourceFile,
      scope,
      diagnostics,
      undefined,
      name,
    );
    if (!bound) return undefined;
    out.push(
      withSpan(
        {
          s: 'var',
          name: irNameOf(bound),
          type: f32T,
          init: { op: 'lit', type: f32T, value },
        } as Stmt,
        sourceFile,
        spanNode,
      ),
    );
  }
  return out;
}

function lowerBindingPattern(
  pattern: ts.BindingPattern,
  decl: ts.VariableDeclaration,
  isConst: boolean,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: ts.Node,
): Stmt[] | undefined {
  if (!decl.initializer) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      'A destructuring declaration needs a value to read from, e.g. const { x, y } = v.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (decl.type && ts.isObjectBindingPattern(pattern)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.type,
      'A destructuring declaration takes no type annotation; each name takes the type of the ' +
        'field it reads.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const annotated = decl.type
    ? mapTsTypeToShaderType(decl.type, sourceFile, diagnostics)
    : undefined;
  if (decl.type && !annotated) return undefined;
  const init = unwrapParens(decl.initializer) as ts.Expression;
  const value =
    ts.isArrayLiteralExpression(init) && ts.isArrayBindingPattern(pattern)
      ? annotated
        ? lowerArrayLiteral(init, annotated, sourceFile, scope, diagnostics)
        : lowerInferredBindingArray(init, sourceFile, scope, diagnostics)
      : lowerExpression(init, sourceFile, scope, diagnostics, annotated);
  if (!value) return undefined;
  if (annotated && typeKey(annotated) !== typeKey(value.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      numericMismatch('Destructuring source', annotated, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const out: Stmt[] = [];
  let base = value;
  if (value.op !== 'varref' && value.op !== 'param' && value.op !== 'constref') {
    const ir = scope.defineTemp('_d', value.type);
    out.push(withSpan({ s: 'let', name: ir, expr: value } as Stmt, sourceFile, spanNode));
    base = { op: 'varref', type: value.type, name: ir };
  }
  return lowerPatternInto(
    pattern,
    base,
    isConst,
    decl,
    sourceFile,
    scope,
    diagnostics,
    spanNode,
    out,
  )
    ? out
    : undefined;
}

function lowerPatternInto(
  pattern: ts.BindingPattern,
  base: Expr,
  isConst: boolean,
  decl: ts.VariableDeclaration,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: ts.Node,
  out: Stmt[],
): boolean {
  const array = ts.isArrayBindingPattern(pattern);
  if (
    array &&
    (base.type.kind !== 'array' ||
      base.type.size === undefined ||
      base.type.sizeOverride !== undefined)
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      pattern,
      'An array pattern needs a fixed-length array. Read a vector by component, e.g. const x = v.x.',
      TS_CODES.UNSUPPORTED,
    );
    return false;
  }
  if (array && base.type.kind === 'array' && pattern.elements.length > base.type.size!) {
    pushDiag(
      diagnostics,
      sourceFile,
      pattern,
      `An array pattern takes ${pattern.elements.length} positions, but its source has ${base.type.size} elements. Omitted positions also count.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return false;
  }
  for (const [index, element] of pattern.elements.entries()) {
    if (ts.isOmittedExpression(element)) continue;
    if (element.dotDotDotToken) {
      pushDiag(
        diagnostics,
        sourceFile,
        element,
        array
          ? 'An array binding rest is not supported. Read the elements you need by index.'
          : 'A rest element has no shader form: a struct is exactly its fields, so there is no ' +
              'remainder to name. Read the fields you need.',
        TS_CODES.UNSUPPORTED,
      );
      return false;
    }
    if (element.initializer) {
      pushDiag(
        diagnostics,
        sourceFile,
        element,
        array
          ? 'An array binding default is not supported: every element of a fixed-length array is present.'
          : 'A default in a pattern has no shader form: every field of a struct is present, so ' +
              'there is nothing for it to stand in for.',
        TS_CODES.UNSUPPORTED,
      );
      return false;
    }
    let read: Expr | undefined;
    if (array && base.type.kind === 'array') {
      read = {
        op: 'index',
        type: base.type.elem,
        base,
        idx: { op: 'lit', type: u32T, value: index },
      };
    } else {
      const fieldNode = element.propertyName ?? element.name;
      if (!ts.isIdentifier(fieldNode)) {
        pushDiag(
          diagnostics,
          sourceFile,
          fieldNode,
          'A field is named by a plain identifier here; a computed name would choose a field at ' +
            'run time, which no shader type does.',
          TS_CODES.UNSUPPORTED,
        );
        return false;
      }
      read = readField(base, fieldNode.text, element, sourceFile, scope, diagnostics);
    }
    if (!read) return false;
    if (ts.isObjectBindingPattern(element.name) || ts.isArrayBindingPattern(element.name)) {
      let receiver = read;
      if (read.op === 'call') {
        const ir = scope.defineTemp('_d', read.type);
        out.push(withSpan({ s: 'let', name: ir, expr: read } as Stmt, sourceFile, element));
        receiver = { op: 'varref', type: read.type, name: ir };
      }
      if (
        !lowerPatternInto(
          element.name,
          receiver,
          isConst,
          decl,
          sourceFile,
          scope,
          diagnostics,
          spanNode,
          out,
        )
      ) {
        return false;
      }
      continue;
    }
    if (
      (read.type.kind === 'struct' ||
        (read.type.kind === 'array' && read.type.size !== undefined)) &&
      !copyOfObject(decl, element.name, isConst, sourceFile, diagnostics, read.type)
    )
      return false;
    if (refuseAtomicDeclaration(read.type, element.name, sourceFile, diagnostics, 'a local'))
      return false;
    if (
      refuseRuntimeArrayLocal(
        read.type,
        element.name.text,
        element.getText(sourceFile),
        element,
        sourceFile,
        diagnostics,
        (name) => scope.structByName(name),
      )
    )
      return false;
    const written = unwrapParens(decl.initializer!) as ts.Expression;
    const from =
      array && ts.isArrayLiteralExpression(written) && pattern === decl.name
        ? written.elements[index]
        : written;
    const carries =
      decl.type === undefined && from !== undefined && !ts.isSpreadElement(from)
        ? carriedBy(
            isConst ? 'const' : 'let',
            element.name.text,
            from,
            read.type,
            (callee) =>
              scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
          )
        : undefined;
    const bound = defineLocal(
      element.name.text,
      read.type,
      !isConst,
      undefined,
      decl,
      sourceFile,
      scope,
      diagnostics,
      undefined,
      element.name,
      undefined,
      undefined,
      carries,
    );
    if (!bound) return false;
    const ir = irNameOf(bound);
    out.push(
      withSpan(
        isConst
          ? ({ s: 'let', name: ir, expr: read } as Stmt)
          : ({ s: 'var', name: ir, type: read.type, init: read } as Stmt),
        sourceFile,
        spanNode,
      ),
    );
  }
  return true;
}

function readField(
  base: Expr,
  field: string,
  at: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (base.type.kind === 'struct') {
    const type = visibleField(base.type.name, field, at, scope);
    if (type && !checkFieldAccess(base.type.name, field, at, sourceFile, scope, diagnostics)) {
      return undefined;
    }
    if (!type) {
      const read = destructuredGetter(
        base.type.name,
        field,
        base,
        at,
        sourceFile,
        scope,
        diagnostics,
      );
      if (read !== 'none') return read;
      if (scope.isWithheld(base.type.name, emittedMemberName(field))) return undefined;
      pushDiag(
        diagnostics,
        sourceFile,
        at,
        unknownNameSentence(`"${authorTypeText(base.type)}" has no field "${field}".`, field, [
          publicFieldNames(base.type.name, scope),
        ]),
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    return { op: 'member', type, base, field };
  }
  const sw = parseSwizzle(base.type, field);
  if (!sw.ok) {
    pushDiag(diagnostics, sourceFile, at, sw.message, TS_CODES.UNKNOWN_NAME);
    return undefined;
  }
  return { op: 'member', type: sw.type, base, field: sw.field };
}

function defineLocal(
  name: string,
  type: ShaderType,
  mutable: boolean,
  constValue: number | boolean | undefined,
  decl: ts.VariableDeclaration,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  aliasOf?: string,
  nameNode: ts.Node = decl.name,
  indexConstValue?: number,
  abstract?: AbstractConst,
  carries?: Carried,
  inferred?: InferredValue,
): Binding | undefined {
  let bound: Binding;
  try {
    bound = scope.define({
      kind: 'local',
      name,
      type,
      mutable,
      constValue,
      indexConstValue,
      ...(aliasOf !== undefined ? { aliasOf } : {}),
      ...(abstract !== undefined ? { abstract } : {}),
      ...(carries !== undefined ? { carries } : {}),
      ...(inferred !== undefined ? { inferred } : {}),
    });
  } catch (e) {
    pushDiag(
      diagnostics,
      sourceFile,
      nameNode,
      e instanceof Error ? e.message : String(e),
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return undefined;
  }
  scope.recordDeclaration(sourceFile, nameNode, { name, kind: 'local', type, mutable });
  scope.bindDeclaration(declaringNode(decl, name), bound);
  return bound;
}

function lowerExpressionStatement(
  node: ts.ExpressionStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  return lowerExpressionAsStatement(node.expression, node, sourceFile, scope, diagnostics);
}

export function lowerVoidArrowBody(
  body: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const expr = unwrapParens(body) as ts.Expression;
  const statement =
    ts.isCallExpression(expr) ||
    ts.isPrefixUnaryExpression(expr) ||
    ts.isPostfixUnaryExpression(expr) ||
    (ts.isBinaryExpression(expr) &&
      expr.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      expr.operatorToken.kind <= ts.SyntaxKind.LastAssignment);
  if (!statement) {
    lowerExpression(expr, sourceFile, scope, diagnostics);
    return [];
  }
  const out: Stmt[] = [];
  if (ts.isCallExpression(expr) && expr.expression.kind !== ts.SyntaxKind.SuperKeyword) {
    const prelude = lowerChainPrelude(expr, sourceFile, scope, diagnostics);
    if (prelude === undefined) return [];
    if (prelude !== 'not-a-chain') out.push(...prelude);
  }
  const lowered = lowerExpressionAsStatement(expr, body, sourceFile, scope, diagnostics);
  if (lowered === undefined) return out;
  for (const one of Array.isArray(lowered) ? lowered : [lowered])
    out.push(withSpan(one, sourceFile, body));
  return out;
}

export function lowerExpressionAsStatement(
  expr: ts.Expression,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  if (ts.isIdentifier(expr) && expr.text === 'discard' && !scope.resolve('discard')) {
    return { s: 'discard' };
  }
  if (ts.isCallExpression(expr)) {
    if (
      ts.isIdentifier(expr.expression) &&
      isBarrierIntrinsic(expr.expression.text) &&
      scope.resolveCallee(expr.expression.text) === undefined
    ) {
      const barrier = lowerBarrierStatement(
        expr.expression.text,
        expr,
        sourceFile,
        scope,
        diagnostics,
      );
      if (barrier === undefined) return undefined;
      recordLoweredExpression(sourceFile, expr, barrier.type);
      return { s: 'call', expr: barrier };
    }
    const mutating = lowerMutatingCall(expr, sourceFile, scope, diagnostics);
    if (mutating !== 'not-a-mutating-call') return mutating;
    const call = lowerCall(expr, sourceFile, scope, diagnostics);
    if (!call) return undefined;
    recordLoweredExpression(sourceFile, expr, call.type);
    if (call.op !== 'call') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${truncate(node.getText(sourceFile))}" builds a value and drops it. Only a function call may stand alone as a statement; assign the value or remove the line.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    return { s: 'call', expr: call };
  }
  if (ts.isPrefixUnaryExpression(expr) || ts.isPostfixUnaryExpression(expr)) {
    return lowerUpdate(expr, sourceFile, scope, diagnostics);
  }
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    if (ts.isIdentifier(expr.left) && expr.left.text === '_' && scope.resolve('_') === undefined) {
      const dropped = lowerExpression(expr.right, sourceFile, scope, diagnostics);
      if (!dropped) return undefined;
      if (dropped.op !== 'call') {
        pushDiag(
          diagnostics,
          sourceFile,
          expr.right,
          `"_ = ..." drops the result of a call. "${truncate(expr.right.getText(sourceFile))}" ` +
            `is not one, so there is nothing to drop; remove the line.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      return { s: 'call', expr: dropped };
    }
    if (ts.isArrayLiteralExpression(unwrapParens(expr.left)))
      return lowerListAssign(
        unwrapParens(expr.left) as ts.ArrayLiteralExpression,
        expr.right,
        sourceFile,
        scope,
        diagnostics,
      );
    return splitSwizzleWrite(
      lowerAssign(expr.left, expr.right, sourceFile, scope, diagnostics),
      scope,
    );
  }
  if (ts.isBinaryExpression(expr)) {
    if (expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken) {
      return lowerNullishAssign(expr, sourceFile, scope, diagnostics);
    }
    const bop = assignOp(expr.operatorToken.kind);
    if (bop !== undefined)
      return splitSwizzleWrite(
        lowerAssignOp(expr.left, bop, expr.right, sourceFile, scope, diagnostics),
        scope,
      );
    const bit = bitwiseAssignOp(expr.operatorToken.kind);
    if (bit !== undefined)
      return splitSwizzleWrite(
        lowerBitwiseAssignOp(expr.left, bit, expr.right, sourceFile, scope, diagnostics),
        scope,
      );
    if (expr.operatorToken.kind === ts.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'Unsigned right shift >>>= is not supported.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
  }
  if (refusedBySemantics(expr)) return undefined;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `Unsupported expression statement "${truncate(node.getText(sourceFile))}".`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}

function readsNoPlace(e: Expr): boolean {
  switch (e.op) {
    case 'lit':
    case 'constref':
    case 'overrideref':
    case 'varref':
    case 'param':
      return true;
    case 'binop':
    case 'compare':
      return readsNoPlace(e.a) && readsNoPlace(e.b);
    case 'unop':
      return readsNoPlace(e.a);
    default:
      return false;
  }
}

function bindIndexes(e: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  switch (e.op) {
    case 'member':
      return { ...e, base: bindIndexes(e.base, scope, out) };
    case 'index': {
      const base = bindIndexes(e.base, scope, out);
      if (readsNoPlace(e.idx)) return { ...e, base };
      const name = scope.defineTemp('_swi', e.idx.type);
      out.push({ s: 'let', name, expr: e.idx });
      return { ...e, base, idx: { op: 'varref', type: e.idx.type, name } };
    }
    default:
      return e;
  }
}

function splitSwizzleWrite(
  stmt: Stmt | undefined,
  scope: LoweringScope,
): Stmt | Stmt[] | undefined {
  if (stmt === undefined || (stmt.s !== 'assign' && stmt.s !== 'assignOp')) return stmt;
  const t = stmt.target;
  if (t.op !== 'member' || !isVec(t.base.type) || t.field.length < 2) return stmt;
  const out: Stmt[] = [];
  const base = bindIndexes(t.base, scope, out);
  const read: Expr = { ...t, base };
  const value: Expr =
    stmt.s === 'assign'
      ? stmt.expr
      : { op: 'binop', type: t.type, bop: stmt.bop, a: read, b: stmt.expr };
  const snap = scope.defineTemp('_sw', t.type);
  out.push({ s: 'let', name: snap, expr: value });
  const lanes = 'xyzw';
  [...t.field].forEach((letter, i) => {
    const one = parseSwizzle(t.base.type, letter);
    if (!one.ok) return;
    out.push({
      s: 'assign',
      target: { op: 'member', type: one.type, base, field: letter },
      expr: {
        op: 'member',
        type: one.type,
        base: { op: 'varref', type: t.type, name: snap },
        field: lanes[i]!,
      },
    });
  });
  return out;
}

function lowerListAssign(
  left: ts.ArrayLiteralExpression,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const bad = left.elements.find(
    (e) => ts.isSpreadElement(e) || ts.isOmittedExpression(e) || ts.isBinaryExpression(e),
  );
  if (bad !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      left,
      'A list assignment takes a name, a field or an element at each place: no rest element, no ' +
        'hole and no default. Write one assignment for that place.',
      TS_CODES.ASSIGN_TARGET,
    );
    return undefined;
  }
  const places: Expr[] = [];
  for (const target of left.elements) {
    const place = lowerLValue(target, sourceFile, scope, diagnostics);
    if (!place) return undefined;
    places.push(place);
  }
  const context: ShaderType | undefined =
    places[0] === undefined
      ? undefined
      : { kind: 'array', elem: places[0].type, size: places.length };
  const value = lowerExpression(right, sourceFile, scope, diagnostics, context);
  if (!value) return undefined;
  if (
    value.type.kind !== 'array' ||
    value.type.size === undefined ||
    value.type.size < left.elements.length
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      `A list assignment of ${String(left.elements.length)} names needs an array of at least ` +
        `${String(left.elements.length)} elements, and "${truncate(right.getText(sourceFile))}" ` +
        `is ${authorTypeText(value.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const elem = value.type.elem;
  const list = scope.canHoist() ? scope.hoistTemp('_list', value) : value;
  const out: Stmt[] = [];
  for (const [i, target] of left.elements.entries()) {
    const place = places[i]!;
    if (typeKey(place.type) !== typeKey(elem)) {
      pushDiag(
        diagnostics,
        sourceFile,
        target,
        `"${truncate(target.getText(sourceFile))}" is ${authorTypeText(place.type)}, and the ` +
          `list gives ${authorTypeText(elem)} at place ${String(i)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    out.push(
      withSpan(
        {
          s: 'assign',
          target: place,
          expr: { op: 'index', type: elem, base: list, idx: { op: 'lit', type: u32T, value: i } },
        } as Stmt,
        sourceFile,
        target,
      ),
    );
  }
  return out;
}

function lowerAssign(
  left: ts.Expression,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const accessor = lowerAccessorTarget(left, false, sourceFile, scope, diagnostics);
  if (accessor === undefined) return undefined;
  const target =
    accessor === 'not-an-accessor'
      ? lowerLValue(left, sourceFile, scope, diagnostics, false, true)
      : undefined;
  if (accessor === 'not-an-accessor' && !target) return undefined;
  if (target && refuseReadonlyWrite(target, left, sourceFile, scope, diagnostics)) return undefined;
  const want = target?.type ?? (accessor as AccessorTarget).type;
  const inner = ts.isParenthesizedExpression(left) ? left.expression : left;
  const bound = ts.isIdentifier(inner) ? scope.resolve(inner.text) : undefined;
  const stated =
    bound === undefined ||
    (bound.inferred === undefined &&
      !(ts.isIdentifier(inner) && declaredWithoutType(inner)) &&
      (target?.op !== 'varref' || kindlessDeclaration(scope.resolveIr(target.name)) === undefined));
  let value = lowerExpression(
    right,
    sourceFile,
    scope,
    diagnostics,
    stated || !isIntScalar(want) ? want : undefined,
  );
  if (!value) return undefined;
  value = retargetIntLitCtx(value, right, want, stated);
  value = reportIntLitRange(value, right, want, sourceFile, diagnostics) ?? value;
  if (target?.op === 'varref' && ts.isIdentifier(inner) && declaredWithoutType(inner)) {
    markReadingsWith(
      scope.resolveIr(target.name),
      readingsOf(value, (n) => scope.resolveIr(n)) ?? assignedReadings(right),
    );
  }
  noteStoredType(undecidedTarget(left, scope, target), value, value.type);
  if (typeKey(want) !== typeKey(value.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      numericMismatch('assign', want, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return target ? { s: 'assign', target, expr: value } : (accessor as AccessorTarget).write(value);
}

function lowerBitwiseAssignOp(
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
    lowerBitwiseAssignOpTo(accessor, left, bop, right, sourceFile, scope, diagnostics),
    accessor,
  );
}

function lowerBitwiseAssignOpTo(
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
  const k = typeKey(target.type);
  if (k !== 'i32' && k !== 'u32') {
    noteIntegerUse(undecidedTarget(left, scope, target));
    pushDiag(
      diagnostics,
      sourceFile,
      left,
      `Bitwise "${bop}=" needs an i32 or u32 target, got ${authorTypeText(target.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  let value = lowerExpression(right, sourceFile, scope, diagnostics);
  if (!value) return undefined;
  if (target.op === 'varref' && bop !== '>>') {
    markReadingsWith(
      scope.resolveIr(target.name),
      readingsOf(value, (n) => scope.resolveIr(n)) ?? twoReadingsOf(right),
    );
  }
  if (bop === '>>') {
    const readings = readingsOf(target, (n) => scope.resolveIr(n)) ?? twoReadingsOf(left);
    if (readings !== undefined) {
      refuseTwoReadings(sourceFile, diagnostics, {
        node: left,
        operation: left.parent,
        operator: '>>=',
        readings,
        target: true,
      });
      return undefined;
    }
  }
  if (isKindlessBitwise(value)) {
    const kind = bop === '<<' || bop === '>>' ? u32T : target.type;
    value = retargetIntLitCtx(value, right, kind);
    if (reportIntLitRange(value, right, kind, sourceFile, diagnostics)) return undefined;
  }
  const isShift = bop === '<<' || bop === '>>';
  const want = isShift ? u32T : target.type;
  const folded = foldNumericLit(
    abstractTreeOf(right)?.integerWritten === true ? (abstractLiteralOf(value) ?? value) : value,
  );
  if (takesIntLiteral(folded, right)) {
    if (folded !== value) noteIntegerRead(right, typeKey(want) === 'u32' ? 'u32' : 'i32');
    if (folded.value < 0 && (isShift || typeKey(want) === 'u32')) {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        isShift
          ? shiftAmountMessage(folded.value)
          : `Bitwise "${bop}=" on a u32 target needs a non-negative value, got ${String(folded.value)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (folded !== value && !isShift && !fitsTarget(folded.value, want)) {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        intLiteralRangeMessage(folded.value, want),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    value = { op: 'lit', type: want, value: folded.value };
  }
  const amount = isShift ? constShiftAmountOutOfRange(value, scope) : undefined;
  if (amount !== undefined) {
    pushDiag(diagnostics, sourceFile, right, shiftAmountMessage(amount), TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  if (isShift && typeKey(value.type) === 'i32') {
    value = { op: 'call', type: u32T, fn: 'u32', args: [value] };
  }
  if (typeKey(value.type) !== typeKey(want)) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      isShift
        ? `Bitwise "${bop}=" needs an i32 or u32 shift amount, got ${authorTypeText(value.type)}.`
        : numericMismatch(`${bop}=`, target.type, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { s: 'assignOp', target, bop, expr: value };
}

function lowerAssignOp(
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
  let value = lowerExpression(right, sourceFile, scope, diagnostics);
  if (!value) return undefined;
  if (!isOptional(target.type) && refuseOptionalUse(value, right, sourceFile, diagnostics))
    return undefined;
  if ((bop === '/' || bop === '%') && foldConstComponents(value, scope)?.some((v) => v === 0)) {
    retractKindlessRefusal(value);
    if (ts.isBinaryExpression(left.parent)) noteZeroDivision(left.parent);
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      `Division by zero: "${right.getText(sourceFile)}" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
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
        ((isIntScalar(value.type) || isIntScalar(target.type)) && !provenTyped(right)))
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
  if (isKindlessBitwise(value)) {
    if (isIntScalar(target.type)) {
      value = retargetIntLitCtx(value, right, target.type, false);
      value = reportIntLitRange(value, right, target.type, sourceFile, diagnostics) ?? value;
    }
  } else if (abstractLiteralOf(value) !== undefined && isNumericScalar(target.type)) {
    value = retargetLit(value, right, target.type);
  } else if (
    value.op === 'lit' &&
    typeof value.value === 'number' &&
    isNumericScalar(target.type) &&
    !statesType(right) &&
    (!isIntScalar(target.type) || takesIntLiteral(value, right))
  ) {
    value = { op: 'lit', type: target.type, value: value.value };
  } else if (isVec(target.type) || isVec64(target.type) || isF64(target.type)) {
    value = retargetLit(value, right, target.type);
  }
  noteStoredType(undecidedTarget(left, scope, target), value, value.type);
  if (typeKey(target.type) !== typeKey(value.type)) {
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

function entryResultStruct(
  expression: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ShaderType | null | undefined {
  if (scope.inferredReturn() === undefined || scope.currentStage() === undefined) return undefined;
  const literal = unwrapParens(expression);
  if (!ts.isObjectLiteralExpression(literal)) return undefined;
  const names: string[] = [];
  for (const p of literal.properties) {
    if (
      (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
      ts.isIdentifier(p.name)
    ) {
      names.push(p.name.text);
    } else return undefined;
  }
  const found = scope.entryResultMatches(names);
  if (found.length === 1) return { kind: 'struct', name: found[0]!.name };
  const which =
    found.length === 0
      ? 'no struct an entry can return'
      : `${found.map((f) => `"${authorTypeText({ kind: 'struct', name: f.name })}"`).join(' and ')} alike`;
  pushDiag(
    diagnostics,
    sourceFile,
    literal,
    `Object literal { ${[...new Set(names)].join(', ')} } matches ${which}, so the entry's result ` +
      `is not known: write the return type.`,
    TS_CODES.UNKNOWN_NAME,
  );
  return null;
}

function lowerIf(
  node: ts.IfStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const optional = optionalConditionSentence(node.expression, scope, sourceFile);
  if (optional !== undefined) {
    pushDiag(diagnostics, sourceFile, node.expression, optional, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  const cond = lowerExpression(node.expression, sourceFile, scope, diagnostics);
  if (!cond) return undefined;
  if (typeKey(cond.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      `if condition must be bool, got ${authorTypeText(cond.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const thenBody = lowerBranch(node.thenStatement, sourceFile, scope, diagnostics);
  const ifArms: { cond: Expr; body: readonly Stmt[] }[] = [{ cond, body: thenBody }];
  let elseBody: readonly Stmt[] | undefined;
  if (node.elseStatement) {
    if (ts.isIfStatement(node.elseStatement)) {
      const nested = lowerIf(node.elseStatement, sourceFile, scope, diagnostics);
      if (nested && nested.s === 'if') {
        ifArms.push(...nested.arms);
        elseBody = nested.elseBody;
      }
    } else {
      elseBody = lowerBranch(node.elseStatement, sourceFile, scope, diagnostics);
    }
  }
  return { s: 'if', arms: ifArms, elseBody };
}

function lowerBranch(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  if (ts.isBlock(node)) return lowerBlock(node, sourceFile, scope, diagnostics);
  scope.push();
  try {
    const one = lowerStatement(node, sourceFile, scope, diagnostics);
    if (!one) return [];
    return Array.isArray(one) ? one : [one];
  } finally {
    scope.pop();
  }
}

function isNumericScalar(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32';
}
