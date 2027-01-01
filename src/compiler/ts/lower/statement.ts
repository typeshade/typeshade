// Implements: Rule 7.4, Rule 7.10 (docs/language-design.md; traced in reqs/).

import { isMarkedHostDeclaration } from '../host-functions/mark.js';
import { writtenText } from '../written-context.js';
import { asOneUnit } from '../sequence/moved.js';
import { isCallerDecided, noteCallerDecided, readsUndecided } from '../use-inference.js';
import {
  hasNoWrittenResult,
  noteCarriedReturn,
  originOf,
  withReadTypes,
  refuseTwoReadings,
  twoReadingsOf,
} from '../abstract-const.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { writtenIntegerTree } from './written-type.js';
import { ModifierFlags, SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile, Statement } from 'typescript/ast';
import {
  isBlock,
  isBreakStatement,
  isCallExpression,
  isConstructorDeclaration,
  isContinueStatement,
  isDoStatement,
  isExpressionStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIfStatement,
  isLabeledStatement,
  isReturnStatement,
  isSetAccessorDeclaration,
  isSwitchStatement,
  isVariableStatement,
  isWhileStatement,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { type ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { type LoweringScope } from '../context.js';
import { lowerExpressionStatement } from './statement/expression-statement.js';
import { lowerChainPrelude } from './chains.js';
import { absentUnion } from '../union/coerce.js';
import { absentAs, holdingAbsence } from '../union/absent-states.js';
import { isUnion } from '../union/registry.js';
import { intoUnion } from '../union/widen.js';
import {
  absentOf,
  absentLiteral,
  optionalAbsence,
  isOptional,
  optionalInner,
  presentOf,
} from '../optional.js';
import { convertOptional } from './optional-values.js';
import {
  pendingKindlessRefusal,
  readingsOf,
  retargetIntLitCtx,
  reportIntLitRange,
} from '../lit-coerce.js';
import { retargetIntegerSelection } from '../retarget-integer-selection.js';
import { lowerExpression } from './expression.js';
import { lowerIntoPlace, readsCounterAs } from './counter-reading.js';
import { lowerFor } from './control.js';
import { lowerForOf } from './control/for-of.js';
import { noteRefusedStatement } from '../fall-through-refusal.js';
import { lowerWhile } from './control/while.js';
import { mainReadTypes } from './control/for-header.js';
import { lowerSwitch } from './control/switch.js';
import { refusedBySemantics } from '../semantic.js';
import { withSpan } from '../span.js';
import { TS_CODES } from '../codes.js';
import { peeking } from './peek.js';
import { asReturnedType } from '../function-values/common-type.js';
import { pushDiag } from './push-diag.js';
import { noteFirstResultOrigin } from '../chosen-f32/origin.js';
import { untypedOrigin } from '../chosen-f32/declared.js';
import { truncate } from './statement/truncate.js';
import { lowerSuperCall } from './statement/declaration-forms.js';
import { lowerVariableStatement } from './statement/declaration.js';
import { lowerBody } from './control/body.js';
import { lowerIf } from './statement/branch.js';
import { entryResultStruct } from './statement/entry-result.js';

export function lowerStatements(
  statements: readonly Statement[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  return scope.withBlockFunctions(statements[0]?.parent, () => {
    const out: Stmt[] = [];
    for (const stmt of statements) {
      const lowered = lowerStatement(stmt, sourceFile, scope, diagnostics);
      if (lowered === undefined) continue;
      if (Array.isArray(lowered)) out.push(...lowered);
      else out.push(lowered);
    }
    return out;
  });
}

export function lowerStatement(
  node: Statement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const mark = scope.hoistMark();
  const errorsBefore = diagnostics.filter((d) => d.category === 'error').length;
  const lowered = scope.withHoisting(true, () =>
    lowerStatementNode(node, sourceFile, scope, diagnostics),
  );
  const hoisted = scope.takeHoisted(mark);
  if (
    lowered === undefined ||
    diagnostics.filter((d) => d.category === 'error').length > errorsBefore
  ) {
    noteRefusedStatement(node);
  }
  if (lowered === undefined) {
    for (const s of hoisted) withSpan(s, sourceFile, node);
    return hoisted.length > 0 ? asOneUnit(hoisted, []) : undefined;
  }
  const list = Array.isArray(lowered) ? lowered : [lowered];
  for (const s of list) withSpan(s, sourceFile, node);
  for (const s of hoisted) withSpan(s, sourceFile, node);
  if (hoisted.length > 0) return asOneUnit(hoisted, list);
  return Array.isArray(lowered) ? lowered : lowered;
}

function lowerStatementNode(
  node: Statement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const whole =
    isExpressionStatement(node) &&
    isCallExpression(node.expression) &&
    node.expression.expression.kind !== SyntaxKind.SuperKeyword
      ? node.expression
      : isReturnStatement(node)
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
  node: Statement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  if (isBlock(node)) return lowerBody(node, sourceFile, scope, diagnostics);
  if (
    isExpressionStatement(node) &&
    isCallExpression(node.expression) &&
    node.expression.expression.kind === SyntaxKind.SuperKeyword
  ) {
    return lowerSuperCall(node.expression, sourceFile, scope, diagnostics);
  }
  if (isReturnStatement(node)) {
    if (!node.expression) {
      const ret = scope.returnType();
      const inner = ret === undefined ? undefined : optionalInner(ret);
      const absentResult =
        ret === undefined ? undefined : absentUnion(ret, 'undefined', (n) => scope.structByName(n));
      if (absentResult !== undefined) return { s: 'return', expr: absentResult };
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
    const returning = scope.ownerNode();
    const first = scope.tentatively(() =>
      returning !== undefined && isCallerDecided(sourceFile, returning)
        ? lowerExpression(node.expression!, sourceFile, scope, diagnostics, contextual)
        : lowerIntoPlace(node.expression!, contextual, sourceFile, scope, diagnostics),
    );
    let expr = first.value;
    if (contextual === undefined)
      expr = asReturnedType(expr, node.expression, sourceFile, scope, diagnostics);
    if (expr && scope.inferredReturn() !== undefined && contextual === undefined) {
      const builtin = (callee: string): boolean =>
        scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined;
      const origin = originOf(node.expression, builtin);
      const onMain =
        origin !== undefined && origin.reaches.length > 0
          ? mainReadTypes(origin.reaches, sourceFile)
          : undefined;
      if (onMain !== undefined) {
        const again = (said: TsCompilerDiagnostic[]): Expr | undefined =>
          withReadTypes(onMain, () => lowerExpression(node.expression!, sourceFile, scope, said));
        if (peeking(scope, (said) => again(said) !== undefined && said.length === 0)) {
          first.drop();
          expr = again([]);
        }
      }
      const fnNode = scope.ownerNode();
      if (
        expr !== undefined &&
        onMain === undefined &&
        scope.returnType() === undefined &&
        scope.returnsAbsence() === 0 &&
        fnNode !== undefined &&
        !isConstructorDeclaration(fnNode) &&
        !isSetAccessorDeclaration(fnNode) &&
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
      if (absentLiteral(node.expression) === undefined)
        noteFirstResultOrigin(owner, untypedOrigin(expr, node.expression, scope));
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
    let fn: Node | undefined = node.parent;
    while (fn !== undefined && !isFunctionLike(fn)) fn = fn.parent;
    if (
      fn !== undefined &&
      isFunctionDeclaration(fn) &&
      hasNoWrittenResult(fn, sourceFile) &&
      getCombinedModifierFlags(fn) & ModifierFlags.Export &&
      !readsCounterAs(expr.type, node.expression, scope)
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
        const inferred = mask === 0 ? expr.type : holdingAbsence(inner, mask);
        (into as { ret: ShaderType }).ret = inferred;
        scope.setReturnType(inferred);
        if (inferred !== expr.type) {
          scope.fillAbsentReturns((absence) =>
            absentAs(inferred, absence, (n) => scope.structByName(n)),
          );
          const wrapped = isUnion(inferred)
            ? intoUnion(expr, inferred, node.expression, sourceFile, scope, diagnostics)
            : isOptional(expr.type)
              ? convertOptional(expr, inferred, node.expression, sourceFile, scope, diagnostics)
              : presentOf(inferred, expr);
          return wrapped === undefined ? undefined : { s: 'return', expr: wrapped };
        }
      }
      return { s: 'return', expr };
    }
    const retargeted = retargetIntLitCtx(
      retargetIntegerSelection(expr, node.expression, ret),
      node.expression,
      ret,
    );
    return {
      s: 'return',
      expr:
        reportIntLitRange(retargeted, node.expression, ret, sourceFile, diagnostics) ?? retargeted,
    };
  }
  if (isIfStatement(node)) return lowerIf(node, sourceFile, scope, diagnostics);
  if (isForStatement(node)) return lowerFor(node, sourceFile, scope, diagnostics);
  if (isWhileStatement(node)) return lowerWhile(node, sourceFile, scope, diagnostics);
  if (isForOfStatement(node)) return lowerForOf(node, sourceFile, scope, diagnostics);
  if (isSwitchStatement(node)) return lowerSwitch(node, sourceFile, scope, diagnostics);
  if (isBreakStatement(node)) {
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
  if (isContinueStatement(node)) {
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
  if (isVariableStatement(node))
    return lowerVariableStatement(node, sourceFile, scope, diagnostics);
  if (isExpressionStatement(node))
    return lowerExpressionStatement(node, sourceFile, scope, diagnostics);
  if (isFunctionDeclaration(node) && node.body !== undefined) return [];
  if (isDoStatement(node)) {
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
  if (isLabeledStatement(node)) {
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
  if (refusedBySemantics(node) || isMarkedHostDeclaration(node)) return undefined;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `Unsupported statement "${truncate(writtenText(node))}".`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}
