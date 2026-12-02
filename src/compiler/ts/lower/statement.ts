// Implements: Rule 7.4, Rule 7.10 (docs/language-design.md; traced in reqs/).

import {
  decidedType,
  inferenceConflict,
  keyOf,
  noteCallerDecided,
  readsUndecided,
  useInferenceActive,
  type InferredValue,
} from '../use-inference.js';
import {
  abstractConstFor,
  abstractTreeOf,
  carriedBy,
  hasNoWrittenResult,
  noteCarriedReturn,
  originOf,
  withReadTypes,
  kindlessSource,
  refuseTwoReadings,
  twoReadingsOf,
} from '../abstract-const.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { writtenIntegerTree, writtenTypeOf } from './written-type.js';
import { listValueOf } from './expression-array/list-values.js';
import { foldIndexConst } from '../index-bound.js';
import ts from 'typescript';
import { isNewObject } from '../new-object.js';
import { secondNameOf } from './second-name.js';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { f32T, type ShaderType } from '../../../core/ir/types.js';
import { resolveMathConst } from '../math-alias.js';
import { mathDeclarationOf, type MathDeclaration } from '../math-binding.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  LoweringScope,
  refusedDeclarationsOf,
  authorTypeText,
  irNameOf,
  writtenText,
} from '../context.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { staticThisClass } from '../class-names.js';
import { refuseAtomicDeclaration } from './atomics.js';
import { refuseRuntimeArrayLocal, runtimeArrayWithin } from './runtime-array.js';
import { lowerBarrierStatement } from './barriers.js';
import { lowerMutatingCall } from './class-methods/mutating.js';
import { lowerChainPrelude } from './chains.js';
import { lowerUserCall } from './expression-misc.js';
import { localFunctionOf } from './local-functions.js';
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
} from './optional-values.js';
import { numericMismatch } from '../numeric.js';
import {
  isIntegerQuotient,
  pendingKindlessRefusal,
  kindlessOrigin,
  markReadingsBinding,
  readingsOf,
  markKindlessBinding,
  markQuotientBinding,
  retargetDeclaredIntLit,
  retargetIntLitCtx,
  reportIntLitRange,
} from '../lit-coerce.js';
import { lowerExpression } from './expression.js';
import { lowerCall } from './expression-call.js';
import { lowerArrayLiteral, refuseListSpread } from './expression-array.js';
import { lowerUntypedList } from './expression-array/untyped-list.js';
import { lowerFor, lowerForOf, lowerUpdate, lowerWhile, mainReadTypes } from './control.js';
import { lowerSwitch } from './control/switch.js';
import { refusedBySemantics } from '../semantic.js';
import { withSpan } from '../span.js';
import { localNumericInference } from '../local-numeric-inference.js';
import { foldConstValue } from '../loop-bound.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from './push-diag.js';
import { unwrapParens } from './statement/roots.js';
import { truncate } from './statement/truncate.js';
import { isComposite } from './statement/composite.js';
import { assignOp, lowerAssignOp } from './statement/compound-assign.js';
import { bitwiseAssignOp, lowerBitwiseAssignOp } from './statement/bitwise-assign.js';
import { splitSwizzleWrite, lowerListAssign, lowerAssign } from './statement/assign.js';
import { defineLocal } from './statement/define-local.js';
import { lowerBindingPattern } from './statement/binding-pattern.js';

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
