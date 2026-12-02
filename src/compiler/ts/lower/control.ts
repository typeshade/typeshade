// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import {
  counterDefaultI32,
  inferredReadAt,
  isOpenCounter,
  noteOpenCounter,
  readsUndecided,
} from '../use-inference.js';
import {
  abstractTreeOf,
  originOf,
  withReadTypes,
  noteFoldedRead,
  peekingReads,
} from '../abstract-const.js';
import type { AbstractConst } from '../abstract-const/types.js';
import { localNumericInference } from '../local-numeric-inference.js';
import ts from 'typescript';
import { objectWrites } from '../object-reference/written.js';
import { optionalInner, logicalTypeKey as typeKey } from '../optional.js';
import type { BinOp, Expr, Stmt } from '../../../core/ir/nodes.js';
import { boolT, i32T, isVec, isVec64, u32T, type ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, dropsRecoveredUse, type LoweringScope } from '../context.js';
import { cloneIr, irNameOf, readOnlyPhrase, writableRemedy, writeRules } from '../context.js';
import {
  analyzeCountedFor,
  type CountedLoop,
  boundWrittenIn,
  foldConstNumber,
  forUpdateRefusal,
  openLoopError,
} from '../loop-bound.js';
import { isIntegerLiteralTree, isIntScalar } from '../lit-coerce.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { numericMismatch } from '../numeric.js';
import { withSpan } from '../span.js';
import { TS_CODES } from '../codes.js';
import { reportIntLitRange, retargetDeclaredIntLit } from '../lit-coerce.js';
import { unknownIdentifierSentence } from '../unknown-sentences.js';
import { arrayLengthOf } from './expression-prop.js';
import { refuseStepThatDoesNotFit } from './for-step-fit.js';
import { refuseParamWrite } from './statement/writable.js';
import { holdIndexesOnce } from './second-name.js';
import { defineLoopElement } from './for-of-element.js';
import { finishAccessorWrite, lowerAccessorTarget, refuseReadonlyWrite } from './class-access.js';
import { unknownNameAlreadyReported } from '../refused-names.js';
import { optionalConditionSentence } from './optional-values.js';
import { pushDiag } from './push-diag.js';
import { isIntegerWritten } from '../integer-written.js';

export function lowerFor(
  node: ts.ForStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const errors = errorCount(diagnostics);
  const loop = lowerForLoop(node, sourceFile, scope, diagnostics);
  if (
    loop === undefined &&
    errorCount(diagnostics) === errors &&
    !readsARefusedName(node, sourceFile, scope, diagnostics)
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'for loop could not be lowered, and no other diagnostic says why. It is refused rather ' +
        'than left out of the module; report it as a compiler bug.',
      TS_CODES.UNSUPPORTED,
    );
  }
  return loop;
}

function errorCount(diagnostics: readonly TsCompilerDiagnostic[]): number {
  return diagnostics.filter((d) => d.category === 'error').length;
}

function readsARefusedName(
  node: ts.ForStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  const refused = (n: ts.Identifier): boolean =>
    scope.declarationRefused(n.text) ||
    unknownNameAlreadyReported(n, n.text, sourceFile, diagnostics);
  const reads = (n: ts.Node): boolean =>
    (ts.isIdentifier(n) && refused(n)) || ts.forEachChild(n, (c) => reads(c) || undefined) === true;
  return [node.initializer, node.condition, node.incrementor].some((h) => h && reads(h));
}

function commaClauses(e: ts.Expression): ts.Expression[] {
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.CommaToken) {
    return [...commaClauses(e.left), ...commaClauses(e.right)];
  }
  return [e];
}

function lowerForLoop(
  node: ts.ForStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  scope.push();
  scope.enterLoop();
  try {
    const pre: Stmt[] = [];
    let counter: (Stmt & { s: 'var' }) | undefined;
    let writtenCounter: ts.VariableDeclaration | undefined;
    const init = node.initializer;
    if (init !== undefined && ts.isVariableDeclarationList(init)) {
      const isLet = (init.flags & ts.NodeFlags.Let) !== 0;
      const single = init.declarations.length === 1;
      for (const decl of init.declarations) {
        const mark = single ? undefined : scope.hoistMark();
        let lowered: Stmt[];
        if (
          single &&
          isLet &&
          decl.type === undefined &&
          decl.initializer !== undefined &&
          isIntegerLiteralTree(decl.initializer)
        ) {
          writtenCounter = decl;
        }
        const startsObject =
          isLet &&
          decl.initializer !== undefined &&
          ((): boolean => {
            const t = peekingReads(() =>
              scope.lower.expression(decl.initializer!, sourceFile, scope, []),
            )?.type;
            return t !== undefined && (t.kind === 'struct' || t.kind === 'array');
          })();
        if (
          isLet &&
          !startsObject &&
          isHeaderCounter(decl, sourceFile) &&
          !isOpenCounter(sourceFile, decl)
        ) {
          const one = lowerHeaderCounter(node, decl, sourceFile, scope, diagnostics);
          if (!one) return undefined;
          withSpan(one, sourceFile, single ? init : decl);
          lowered = [one];
          if (single) counter = one;
        } else {
          const before = diagnostics.length;
          const list = scope.lower.declarationList(
            init,
            single ? init : decl,
            sourceFile,
            scope,
            diagnostics,
            [decl],
          );
          if (list === undefined && (startsObject ? diagnostics.length > before : true))
            return undefined;
          lowered = list === undefined ? [] : Array.isArray(list) ? list : [list];
        }
        if (mark !== undefined) pre.push(...scope.takeHoisted(mark));
        pre.push(...lowered);
      }
    } else if (init !== undefined) {
      const clauses = commaClauses(init);
      for (const clause of clauses) {
        const one = lowerHeaderClause(clause, clauses.length > 1, sourceFile, scope, diagnostics);
        if (one === undefined) return undefined;
        pre.push(...one);
      }
    }
    let cond: Expr = { op: 'lit', type: boolT, value: true };
    if (node.condition !== undefined) {
      const optional = optionalConditionSentence(node.condition, scope, sourceFile);
      if (optional !== undefined) {
        pushDiag(diagnostics, sourceFile, node.condition, optional, TS_CODES.TYPE_MISMATCH);
        return undefined;
      }
      const lowered = scope.withHoisting(false, () =>
        scope.lower.expression(node.condition!, sourceFile, scope, diagnostics),
      );
      if (!lowered) return undefined;
      if (typeKey(lowered.type) !== 'bool') {
        pushDiag(
          diagnostics,
          sourceFile,
          node.condition,
          `for condition must be bool, got ${authorTypeText(lowered.type)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      cond = lowered;
    }
    const clauses = node.incrementor === undefined ? [] : commaClauses(node.incrementor);
    let update: Stmt[] | undefined;
    let counted: CountedLoop | undefined;
    if (counter !== undefined && node.condition !== undefined && clauses.length === 1) {
      const shown = counterShown(node);
      const scratch: TsCompilerDiagnostic[] = [...diagnostics];
      const step = scope.withHoisting(false, () =>
        lowerUpdate(clauses[0]!, sourceFile, scope, scratch, shown),
      );
      const aside = scratch.slice(diagnostics.length);
      const own = aside.filter((d) => d.category === 'error' && d.code !== TS_CODES.LOOP_INDUCTION);
      if (own.length > 0) {
        if (writtenCounter !== undefined) noteOpenCounter(sourceFile, writtenCounter);
        diagnostics.push(...aside);
        return undefined;
      }
      if (step !== undefined && !aside.some((d) => d.category === 'error')) {
        withSpan(step, sourceFile, node.incrementor!);
        const verdict = analyzeCountedFor(counter, cond, step, scope);
        if (!verdict.ok && verdict.endless) {
          pushDiag(diagnostics, sourceFile, node, verdict.message, verdict.code);
          return undefined;
        }
        if (verdict.ok) counted = verdict.loop;
        diagnostics.push(...aside);
        update = [step];
      }
    }
    if (update === undefined) {
      update = [];
      for (const clause of clauses) {
        const one = lowerHeaderClause(clause, true, sourceFile, scope, diagnostics);
        if (one === undefined) return undefined;
        update.push(...one);
      }
    }
    if (counted === undefined) {
      const err = openLoopError(
        cond,
        scope,
        bodyHasExit(node.statement),
        `for (${headerText(node, sourceFile)})`,
      );
      if (err) {
        pushDiag(diagnostics, sourceFile, node, err.message, err.code);
        return undefined;
      }
    }
    const body = lowerBody(node.statement, sourceFile, scope, diagnostics);
    if (counted !== undefined && boundWrittenIn(cond, counter!.name, scope, body) === undefined) {
      return [
        ...pre.filter((s) => s !== counter),
        { s: 'for', init: counter!, cond, update: update[0]!, body, counted: countedFact(counted) },
      ];
    }
    if (writtenCounter !== undefined) noteOpenCounter(sourceFile, writtenCounter);
    return openFor(pre, cond, update, body, scope);
  } finally {
    scope.exitLoop();
    scope.pop();
  }
}

function counterShown(node: ts.ForStatement): string {
  const list = node.initializer;
  const decl = list && ts.isVariableDeclarationList(list) ? list.declarations[0] : undefined;
  return decl && ts.isIdentifier(decl.name) ? decl.name.text : '';
}

function headerText(node: ts.ForStatement, sourceFile: ts.SourceFile): string {
  const parts = [node.initializer, node.condition, node.incrementor].map(
    (n) => n?.getText(sourceFile) ?? '',
  );
  return parts.every((p) => p === '') ? ';;' : parts.join('; ').trimEnd();
}

function lowerHeaderClause(
  clause: ts.Expression,
  stamp: boolean,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const mark = scope.hoistMark();
  const lowered = scope.withHoisting(true, () =>
    scope.lower.expressionAsStatement(clause, clause, sourceFile, scope, diagnostics),
  );
  const hoisted = scope.takeHoisted(mark);
  if (lowered === undefined) return undefined;
  const list = [...hoisted, ...(Array.isArray(lowered) ? lowered : [lowered])];
  if (stamp) for (const s of list) withSpan(s, sourceFile, clause);
  return list;
}

function openFor(
  pre: readonly Stmt[],
  cond: Expr,
  update: readonly Stmt[],
  body: readonly Stmt[],
  scope: LoweringScope,
): Stmt | Stmt[] {
  const first = pre[0];
  const step = update[0];
  if (
    pre.length === 1 &&
    first!.s === 'var' &&
    update.length === 1 &&
    (step!.s === 'assign' || step!.s === 'assignOp') &&
    step!.target.op === 'varref'
  ) {
    return { s: 'for', init: first!, cond, update: step!, body };
  }
  const name = scope.defineTemp('_w', i32T, true);
  const w = { op: 'varref' as const, type: i32T, name };
  const loop: Stmt = {
    s: 'for',
    init: { s: 'var', name, type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
    cond,
    update: {
      s: 'assign',
      target: w,
      expr: { op: 'binop', type: i32T, bop: '+', a: w, b: { op: 'lit', type: i32T, value: 1 } },
    },
    body: update.length === 0 ? body : withUpdates(body, update, true),
  };
  return pre.length === 0 ? loop : [...pre, loop];
}

function withUpdates(body: readonly Stmt[], update: readonly Stmt[], atEnd: boolean): Stmt[] {
  const copy = (): Stmt[] => update.map((s) => cloneIr(s));
  const out: Stmt[] = [];
  for (const s of body) {
    switch (s.s) {
      case 'continue':
        out.push(...copy(), s);
        break;
      case 'if':
        out.push({
          ...s,
          arms: s.arms.map((a) => ({ ...a, body: withUpdates(a.body, update, false) })),
          ...(s.elseBody !== undefined ? { elseBody: withUpdates(s.elseBody, update, false) } : {}),
        });
        break;
      case 'switch':
        out.push({
          ...s,
          cases: s.cases.map((c) => ({ ...c, body: withUpdates(c.body, update, false) })),
          ...(s.defaultBody !== undefined
            ? { defaultBody: withUpdates(s.defaultBody, update, false) }
            : {}),
        });
        break;
      default:
        out.push(s);
    }
  }
  const last = out[out.length - 1];
  const leaves =
    last !== undefined &&
    (last.s === 'continue' || last.s === 'break' || last.s === 'return' || last.s === 'discard');
  if (atEnd && !leaves) out.push(...copy());
  return out;
}

function isHeaderCounter(decl: ts.VariableDeclaration, sourceFile: ts.SourceFile): boolean {
  if (!ts.isIdentifier(decl.name) || decl.initializer === undefined) return false;
  if (decl.type === undefined) return true;
  const mapped = mapTsTypeToShaderType(decl.type, sourceFile, []);
  return mapped !== undefined && isIntScalar(mapped);
}

function comparedBound(node: ts.ForStatement, name: string): ts.Expression | undefined {
  const isCounter = (e: ts.Expression): boolean => ts.isIdentifier(e) && e.text === name;
  const compared = (e: ts.Expression): ts.BinaryExpression | undefined => {
    if (ts.isParenthesizedExpression(e)) return compared(e.expression);
    if (!ts.isBinaryExpression(e)) return undefined;
    if (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return compared(e.left) ?? compared(e.right);
    }
    const counted = isCounter(e.left) || isCounter(e.right);
    return isComparison(e.operatorToken.kind) && counted ? e : undefined;
  };
  const cond = node.condition && compared(node.condition);
  if (!cond) return undefined;
  return isCounter(cond.left) ? cond.right : cond.left;
}

function isComparison(kind: ts.SyntaxKind): boolean {
  switch (kind) {
    case ts.SyntaxKind.LessThanToken:
    case ts.SyntaxKind.LessThanEqualsToken:
    case ts.SyntaxKind.GreaterThanToken:
    case ts.SyntaxKind.GreaterThanEqualsToken:
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return true;
    default:
      return false;
  }
}

function lowerHeaderCounter(
  node: ts.ForStatement,
  decl: ts.VariableDeclaration,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): (Stmt & { s: 'var' }) | undefined {
  const name = (decl.name as ts.Identifier).text;
  const written = decl.initializer!;
  const annotated = decl.type
    ? mapTsTypeToShaderType(decl.type, sourceFile, diagnostics)
    : undefined;
  let init = scope.lower.expression(written, sourceFile, scope, diagnostics);
  if (!init) return undefined;
  let start: ts.Expression = written;
  while (ts.isParenthesizedExpression(start)) start = start.expression;
  const bound = comparedBound(node, name);
  const boundExpr =
    bound === undefined
      ? undefined
      : peekingReads(() => scope.lower.expression(bound, sourceFile, scope, []));
  const boundType = boundExpr?.type;
  const intBound =
    bound !== undefined &&
    ((isIntegerLiteralTree(bound) && (abstractTreeOf(bound)?.reads.length ?? 0) === 0) ||
      (boundType !== undefined && isIntScalar(boundType)));
  const floatWritten = ts.isNumericLiteral(start) && !isIntegerWritten(start);
  const builtin = (callee: string): boolean =>
    scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined;
  const origin = decl.type === undefined ? originOf(written, builtin) : undefined;
  const fromConstant = origin !== undefined && origin.reaches.length > 0;
  const onMain = fromConstant ? mainReadTypes(origin.reaches, sourceFile) : undefined;
  if (onMain !== undefined) {
    const scratch: TsCompilerDiagnostic[] = [];
    const again = withReadTypes(onMain, () =>
      scope.lower.expression(written, sourceFile, scope, scratch),
    );
    if (again !== undefined) init = again;
  }
  const conversion =
    decl.type === undefined &&
    ts.isCallExpression(start) &&
    ts.isIdentifier(start.expression) &&
    ['i32', 'u32'].includes(start.expression.text) &&
    scope.resolveCallee(start.expression.text) === undefined;
  if (!fromConstant && !conversion && (annotated !== undefined || !floatWritten || intBound)) {
    const hint =
      decl.type === undefined &&
      ts.isNumericLiteral(start) &&
      /^\d+$/.test(start.text) &&
      boundType !== undefined &&
      typeKey(boundType) === 'u32'
        ? boundType
        : undefined;
    const undecided =
      readsUndecided(init) || (boundExpr !== undefined && readsUndecided(boundExpr));
    const counterType = annotated ?? hint ?? (undecided ? counterDefaultI32 : i32T);
    init = retargetDeclaredIntLit(init, written, counterType);
    if (reportIntLitRange(init, written, counterType, sourceFile, diagnostics)) return undefined;
  }
  if (annotated && typeKey(annotated) !== typeKey(init.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      numericMismatch(`for-init ${name}`, annotated, init.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const type: ShaderType = annotated ?? init.type;
  const read =
    decl.type === undefined && ts.isIdentifier(start) ? inferredReadAt(start) : undefined;
  const startValue = read !== undefined && read.type === undefined ? read : undefined;
  const bound_ = scope.define({
    kind: 'local',
    name,
    type,
    mutable: true,
    constValue: init.op === 'lit' ? init.value : undefined,
    ...(fromConstant ? { carries: origin } : {}),
    ...(startValue !== undefined ? { inferred: startValue } : {}),
  });
  scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'local', type, mutable: true });
  scope.bindDeclaration(decl, bound_);
  return { s: 'var', name: irNameOf(bound_), type, init };
}

export function mainReadTypes(
  reaches: readonly AbstractConst[],
  sourceFile: ts.SourceFile,
): Map<AbstractConst, ShaderType> | undefined {
  const typeOf = (info: AbstractConst): ShaderType | undefined => {
    const decl = info.nameNode.parent;
    if (!ts.isVariableDeclaration(decl) || info.nameNode.getSourceFile() !== sourceFile) {
      return undefined;
    }
    const own = localNumericInference(decl, sourceFile)?.type;
    if (own !== undefined) return own;
    const from = info.sources.map(typeOf);
    const first = from[0];
    return first !== undefined &&
      from.every((t) => t !== undefined && typeKey(t) === typeKey(first))
      ? first
      : undefined;
  };
  const types = new Map<AbstractConst, ShaderType>();
  for (const info of reaches) {
    const type = typeOf(info);
    if (type === undefined) return undefined;
    types.set(info, type);
  }
  return types.size > 0 ? types : undefined;
}

export function lowerWhile(
  node: ts.WhileStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const optional = optionalConditionSentence(node.expression, scope, sourceFile);
  if (optional !== undefined) {
    pushDiag(diagnostics, sourceFile, node.expression, optional, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  const cond = scope.withHoisting(false, () =>
    scope.lower.expression(node.expression, sourceFile, scope, diagnostics),
  );
  if (!cond) return undefined;
  const written = node.expression.getText(sourceFile);
  if (typeKey(cond.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      whileConditionSentence(cond, written, scope),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const err = openLoopError(cond, scope, bodyHasExit(node.statement), `while (${written})`);
  if (err) {
    pushDiag(diagnostics, sourceFile, node, err.message, err.code);
    return undefined;
  }
  scope.enterLoop();
  try {
    const name = scope.defineTemp('_w', i32T, true);
    const body = lowerBody(node.statement, sourceFile, scope, diagnostics);
    const w = { op: 'varref' as const, type: i32T, name };
    return {
      s: 'for',
      init: { s: 'var', name, type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
      cond,
      update: {
        s: 'assign',
        target: w,
        expr: { op: 'binop', type: i32T, bop: '+', a: w, b: { op: 'lit', type: i32T, value: 1 } },
      },
      body,
    };
  } finally {
    scope.exitLoop();
  }
}

function whileConditionSentence(cond: Expr, written: string, scope: LoweringScope): string {
  const type = cond.type;
  const said = `while condition must be bool, got ${authorTypeText(type)}.`;
  if (foldConstNumber(cond, scope) !== undefined) return said;
  const operand = /^[\w$.]+$/.test(written) ? written : `(${written})`;
  if (type.kind === 'scalar' && (type.scalar === 'f32' || isIntScalar(type))) {
    return `${said} Compare it with zero: while (${operand} !== ${type.scalar === 'f32' ? '0.' : '0'}).`;
  }
  if (isVec(type) && type.elem === 'bool') {
    return `${said} Reduce it: while (any(${written})) or while (all(${written})).`;
  }
  return said;
}

function bodyHasExit(body: ts.Statement): boolean {
  const walk = (n: ts.Node, ownsBreak: boolean): boolean => {
    if (ts.isReturnStatement(n)) return true;
    if (ts.isBreakStatement(n)) return ownsBreak && n.label === undefined;
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) return false;
    const nested = ts.isIterationStatement(n, false) || ts.isSwitchStatement(n) ? false : ownsBreak;
    return ts.forEachChild(n, (c) => walk(c, nested) || undefined) === true;
  };
  return walk(body, true);
}

export function lowerForOf(
  node: ts.ForOfStatement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  if (node.awaitModifier) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'for await iterates an async JS iterable. Shader functions are synchronous.',
      TS_CODES.HOST_STMT,
    );
    return undefined;
  }
  const list = node.initializer;
  const decl = ts.isVariableDeclarationList(list) ? list.declarations[0] : undefined;
  if (
    !ts.isVariableDeclarationList(list) ||
    list.declarations.length !== 1 ||
    !decl ||
    !ts.isIdentifier(decl.name) ||
    (list.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let)) === 0
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      list,
      'for-of declares one element: `for (const x of xs)` or `for (let x of xs)`.',
      TS_CODES.LOOP_INDUCTION,
    );
    return undefined;
  }
  const array = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
  if (!array) return undefined;
  if (array.type.kind !== 'array') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      `for-of iterates an array; this is a ${authorTypeText(array.type)}. Index it with a counted ` +
        `for, or write the value into an array<T, N>.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (!isPlace(array)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      'for-of reads its array on every trip, so the array has to be a name: bind it first, ' +
        '`const xs = …; for (const x of xs)`.',
      TS_CODES.LOOP_BOUND,
    );
    return undefined;
  }
  const fixed = holdIndexesOnce(array, scope);
  if (fixed === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      'for-of reads its array on every trip, and this array is reached through an index that ' +
        'may change: bind the index first, `const k = …; for (const x of xs[k])`.',
      TS_CODES.LOOP_BOUND,
    );
    return undefined;
  }
  return lowerForOfOver(
    node,
    list,
    decl as ts.VariableDeclaration & { readonly name: ts.Identifier },
    fixed as Expr & { readonly type: { readonly kind: 'array' } & ShaderType },
    sourceFile,
    scope,
    diagnostics,
  );
}

function lowerForOfOver(
  node: ts.ForOfStatement,
  list: ts.VariableDeclarationList,
  decl: ts.VariableDeclaration & { readonly name: ts.Identifier },
  array: Expr & { readonly type: { readonly kind: 'array' } & ShaderType },
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const length =
    array.type.size !== undefined
      ? ({ op: 'lit', type: u32T, value: array.type.size } as const)
      : arrayLengthOf(array, node.expression, sourceFile, scope, diagnostics);
  if (!length) return undefined;
  const elemType = array.type.elem;
  const mutable = (list.flags & ts.NodeFlags.Let) !== 0;
  scope.push();
  scope.enterLoop();
  try {
    const i = { op: 'varref' as const, type: u32T, name: scope.defineTemp('_i', u32T, true) };
    let element;
    try {
      element = defineLoopElement(scope, decl.name.text, elemType, mutable, array);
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
      name: decl.name.text,
      kind: 'local',
      type: elemType,
      mutable,
    });
    const read: Expr = { op: 'index', type: elemType, base: array, idx: i };
    const through = objectWrites(decl.name.text, node.statement, sourceFile, node);
    const inner = optionalInner(elemType);
    const held = inner ?? elemType;
    const object = held.kind === 'struct' || held.kind === 'array';
    const names = object && inner === undefined && isPlace(array) && !through.whole;
    const arrayRoot = ((): string | undefined => {
      let at = array as Expr;
      while (at.op === 'member' || at.op === 'index') at = at.base;
      return at.op === 'varref' || at.op === 'param' ? at.name : undefined;
    })();
    if (
      object &&
      inner !== undefined &&
      (through.member ||
        (arrayRoot !== undefined &&
          objectWrites(arrayRoot, node.statement, sourceFile, node).member))
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl.name,
        `"${decl.name.text}" names an element that may be absent, and the loop writes the ` +
          `array or the element. A loop name over objects that may be absent, written in the ` +
          `loop, is not supported yet (change 0142, stage 2). Loop over the indexes.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (names && through.captured) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl.name,
        `"${decl.name.text}" names an element of the array, and a function inside the loop ` +
          `uses "${decl.name.text}". A loop name that a local function captures is not ` +
          `supported yet (change 0142, stage 2). Loop over the indexes and read the element ` +
          `in that function.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (names) {
      for (const use of usesOf(decl.name.text, node.statement))
        scope.setChainAlias(use, (): Expr => ({
          op: 'index',
          type: elemType,
          base: array,
          idx: i,
        }));
    }
    const bind: Stmt = mutable
      ? { s: 'var', name: irNameOf(element), type: elemType, init: read }
      : { s: 'let', name: irNameOf(element), expr: read };
    withSpan(bind, sourceFile, list);
    const body = lowerBody(node.statement, sourceFile, scope, diagnostics);
    const one = { op: 'lit' as const, type: u32T, value: 1 };
    return {
      s: 'for',
      init: { s: 'var', name: i.name, type: u32T, init: { op: 'lit', type: u32T, value: 0 } },
      cond: { op: 'compare', type: boolT, cop: '<', a: i, b: length },
      update: { s: 'assign', target: i, expr: { op: 'binop', type: u32T, bop: '+', a: i, b: one } },
      body: names ? body : [bind, ...body],
      counted: {
        name: i.name,
        op: 'add',
        step: 1,
        start: 0,
        ...(array.type.size !== undefined
          ? { bound: array.type.size, trips: array.type.size }
          : {}),
      },
    };
  } finally {
    scope.exitLoop();
    scope.pop();
  }
}

function usesOf(name: string, body: ts.Node): ts.Identifier[] {
  const out: ts.Identifier[] = [];
  const walk = (n: ts.Node): void => {
    if (
      ts.isFunctionLike(n) &&
      n.parameters.some((q) => ts.isIdentifier(q.name) && q.name.text === name)
    )
      return;
    if (ts.isIdentifier(n) && n.text === name) {
      const parent = n.parent;
      const property =
        (ts.isPropertyAccessExpression(parent) && parent.name === n) ||
        (ts.isPropertyAssignment(parent) && parent.name === n) ||
        (ts.isVariableDeclaration(parent) && parent.name === n);
      if (!property) out.push(n);
    }
    ts.forEachChild(n, walk);
  };
  walk(body);
  return out;
}

function countedFact(loop: CountedLoop): NonNullable<(Stmt & { s: 'for' })['counted']> {
  return {
    name: loop.name,
    op: loop.op,
    step: loop.step,
    ...(loop.start !== undefined ? { start: loop.start } : {}),
    ...(loop.bound !== undefined ? { bound: loop.bound } : {}),
    ...(loop.trips !== undefined ? { trips: loop.trips } : {}),
  };
}

function isPlace(e: Expr): boolean {
  switch (e.op) {
    case 'varref':
    case 'param':
    case 'constref':
    case 'externref':
      return true;
    case 'member':
      return isPlace(e.base);
    case 'index':
      return isPlace(e.base) && (isPlace(e.idx) || e.idx.op === 'lit');
    default:
      return false;
  }
}

function forUpdateOp(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.PlusEqualsToken:
      return '+';
    case ts.SyntaxKind.MinusEqualsToken:
      return '-';
    case ts.SyntaxKind.AsteriskEqualsToken:
      return '*';
    case ts.SyntaxKind.SlashEqualsToken:
      return '/';
    default:
      return undefined;
  }
}

export function lowerUpdate(
  expr: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  counter?: string,
): Stmt | undefined {
  const refuse = (): undefined => {
    if (counter === undefined) {
      pushDiag(diagnostics, sourceFile, expr, 'Unsupported update operator.', TS_CODES.UNSUPPORTED);
    } else {
      pushDiag(diagnostics, sourceFile, expr, forUpdateRefusal(counter), TS_CODES.LOOP_INDUCTION);
    }
    return undefined;
  };
  if (ts.isPrefixUnaryExpression(expr) || ts.isPostfixUnaryExpression(expr)) {
    const op = expr.operator;
    if (op !== ts.SyntaxKind.PlusPlusToken && op !== ts.SyntaxKind.MinusMinusToken) {
      return refuse();
    }
    const targetExpr = expr.operand;
    const accessor = lowerAccessorTarget(targetExpr, true, sourceFile, scope, diagnostics);
    if (accessor === undefined) return undefined;
    const viaName = ts.isIdentifier(targetExpr);
    let target: Expr | undefined;
    if (accessor !== 'not-an-accessor') {
      target = accessor.read;
    } else if (viaName && ts.isIdentifier(targetExpr)) {
      const binding = scope.resolve(targetExpr.text);
      if (!binding && scope.declarationRefused(targetExpr.text)) return undefined;
      if (!binding) {
        if (!unknownNameAlreadyReported(targetExpr, targetExpr.text, sourceFile, diagnostics)) {
          pushDiag(
            diagnostics,
            sourceFile,
            targetExpr,
            unknownIdentifierSentence(
              targetExpr,
              `Cannot assign to unknown name "${targetExpr.text}".`,
            ),
            TS_CODES.UNKNOWN_NAME,
          );
        }
        return undefined;
      }
      const rules = writeRules(binding);
      if (!rules.mutable) {
        pushDiag(
          diagnostics,
          sourceFile,
          expr,
          `Cannot assign to "${targetExpr.text}" — it is ${readOnlyPhrase(rules.kind)}.` +
            writableRemedy(rules, sourceFile),
          TS_CODES.CONST_ASSIGN,
        );
        return undefined;
      }
      if (rules.kind === 'param') {
        refuseParamWrite(expr, targetExpr.text, sourceFile, diagnostics);
        return undefined;
      }
      if (dropsRecoveredUse(sourceFile, binding)) return undefined;
      binding.capture?.byRef();
      target = withSpan(
        {
          op: binding.kind === 'param' ? 'param' : 'varref',
          type: binding.type,
          name: irNameOf(binding),
        } as Expr,
        sourceFile,
        targetExpr,
      );
    } else {
      target = scope.lower.lvalue(targetExpr, sourceFile, scope, diagnostics);
      if (target && refuseReadonlyWrite(target, targetExpr, sourceFile, scope, diagnostics)) {
        return undefined;
      }
    }
    if (!target) return undefined;
    const token = op === ts.SyntaxKind.PlusPlusToken ? '++' : '--';
    if (!isSteppable(target.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        expr,
        isVec(target.type) || isVec64(target.type)
          ? `Cannot apply ${token} to ${authorTypeText(target.type)}: a vector has no literal to step by. Write the addition out${stepHint(target.type)}.`
          : `Cannot apply ${token} to ${authorTypeText(target.type)}: ${token} steps a numeric scalar (f32, i32, u32, f64).`,
        TS_CODES.ASSIGN_TARGET,
      );
      return undefined;
    }
    const bop = op === ts.SyntaxKind.PlusPlusToken ? '+' : '-';
    const one: Expr = { op: 'lit', type: target.type, value: 1 };
    if (viaName || isVec64(target.type)) {
      return finishAccessorWrite(
        {
          s: 'assign',
          target,
          expr: { op: 'binop', type: target.type, bop, a: target, b: one },
        },
        accessor,
      );
    }
    return finishAccessorWrite({ s: 'assignOp', target, bop, expr: one }, accessor);
  }
  if (ts.isBinaryExpression(expr)) {
    const step = stepOf(expr);
    if (step !== undefined) {
      const bop = step.bop;
      const left = expr.left;
      if (!ts.isIdentifier(left)) return refuse();
      const binding = scope.resolve(left.text);
      if (!binding) {
        if (!unknownNameAlreadyReported(left, left.text, sourceFile, diagnostics)) {
          pushDiag(
            diagnostics,
            sourceFile,
            left,
            unknownIdentifierSentence(left, `Cannot assign to unknown name "${left.text}".`),
            TS_CODES.UNKNOWN_NAME,
          );
        }
        return undefined;
      }
      let rhs: Expr | undefined;
      if (step.sum === undefined) {
        rhs = scope.lower.expression(step.by, sourceFile, scope, diagnostics);
        if (!rhs) return undefined;
      } else {
        const sum = scope.lower.expression(step.sum, sourceFile, scope, diagnostics);
        if (!sum) return undefined;
        if (sum.op !== 'binop') return refuse();
        rhs = step.first ? sum.a : sum.b;
      }
      if (isFoldableStepType(binding.type)) {
        const folded = foldConstNumber(rhs, scope);
        if (
          refuseStepThatDoesNotFit(
            expr,
            step,
            binding.type,
            rhs,
            folded,
            scope,
            sourceFile,
            diagnostics,
          )
        ) {
          return undefined;
        }
        if (folded !== undefined) {
          rhs = { op: 'lit', type: binding.type, value: folded };
          noteFoldedRead(step.by, binding.type);
        }
      }
      const rules = writeRules(binding);
      if (rules.kind === 'param') {
        refuseParamWrite(expr, left.text, sourceFile, diagnostics);
        return undefined;
      }
      if (!rules.mutable) {
        pushDiag(
          diagnostics,
          sourceFile,
          expr,
          `Cannot assign to "${left.text}" — it is ${readOnlyPhrase(rules.kind)}.`,
          TS_CODES.CONST_ASSIGN,
        );
        return undefined;
      }
      binding.capture?.byRef();
      const target: Expr = withSpan(
        {
          op: binding.kind === 'param' ? 'param' : 'varref',
          type: binding.type,
          name: irNameOf(binding),
        } as Expr,
        sourceFile,
        left,
      );
      if (step.sum) {
        const [a, b] = step.first ? [rhs, target] : [target, rhs];
        return { s: 'assign', target, expr: { op: 'binop', type: binding.type, bop, a, b } };
      }
      return { s: 'assignOp', target, bop, expr: rhs };
    }
  }
  return refuse();
}

function stepOf(
  expr: ts.BinaryExpression,
):
  | { bop: BinOp; by: ts.Expression; sum: ts.BinaryExpression | undefined; first: boolean }
  | undefined {
  const compound = forUpdateOp(expr.operatorToken.kind);
  if (compound !== undefined) {
    return { bop: compound, by: expr.right, sum: undefined, first: false };
  }
  if (expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !ts.isIdentifier(expr.left)) {
    return undefined;
  }
  const name = expr.left.text;
  const bare = (e: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(e) ? bare(e.expression) : e;
  const isName = (e: ts.Expression): boolean => {
    const b = bare(e);
    return ts.isIdentifier(b) && b.text === name;
  };
  const right = bare(expr.right);
  if (!ts.isBinaryExpression(right)) return undefined;
  const kind = right.operatorToken.kind;
  if (kind === ts.SyntaxKind.PlusToken || kind === ts.SyntaxKind.MinusToken) {
    const bop = kind === ts.SyntaxKind.PlusToken ? '+' : '-';
    if (isName(right.left)) return { bop, by: right.right, sum: right, first: false };
    if (bop === '+' && isName(right.right)) {
      return { bop, by: right.left, sum: right, first: true };
    }
  }
  return undefined;
}

function isFoldableStepType(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32';
}

function stepHint(t: ShaderType): string {
  if (!isVec(t)) return '';
  const one = t.elem === 'f32' ? '1.' : t.elem === 'i32' || t.elem === 'u32' ? '1' : undefined;
  if (one === undefined) return '';
  const suffix = t.elem === 'f32' ? '' : t.elem === 'i32' ? 'i' : 'u';
  return `, e.g. v = v + vec${t.n}${suffix}(${Array.from({ length: t.n }, () => one).join(', ')})`;
}

function isSteppable(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32' || k === 'f64';
}

function lowerBody(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  if (ts.isBlock(node))
    return scope.lower.statements(node.statements, sourceFile, scope, diagnostics);
  const one = scope.lower.statement(node, sourceFile, scope, diagnostics);
  if (!one) return [];
  return Array.isArray(one) ? one : [one];
}
