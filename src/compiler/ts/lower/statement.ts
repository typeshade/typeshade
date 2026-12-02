// Implements: Rule 7.4, Rule 7.10 (docs/language-design.md; traced in reqs/).

import { noteCallerDecided, readsUndecided } from '../use-inference.js';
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
import ts from 'typescript';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { type ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { LoweringScope, authorTypeText } from '../context.js';
import { lowerExpressionStatement } from './statement/expression-statement.js';
export {
  lowerVoidArrowBody,
  lowerExpressionAsStatement,
} from './statement/expression-statement.js';
import { lowerChainPrelude } from './chains.js';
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
import { convertOptional, optionalConditionSentence } from './optional-values.js';
import {
  pendingKindlessRefusal,
  readingsOf,
  retargetIntLitCtx,
  reportIntLitRange,
} from '../lit-coerce.js';
import { lowerExpression } from './expression.js';
import { lowerFor, lowerForOf, lowerWhile, mainReadTypes } from './control.js';
import { lowerSwitch } from './control/switch.js';
import { refusedBySemantics } from '../semantic.js';
import { withSpan } from '../span.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from './push-diag.js';
import { unwrapParens } from './statement/roots.js';
import { truncate } from './statement/truncate.js';
import { lowerSuperCall } from './statement/declaration-forms.js';
import { localFunctionOf } from './local-functions.js';
import { lowerDeclarationKind } from './statement/declaration-kind.js';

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
