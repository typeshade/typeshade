// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isArrowFunction,
  isAsExpression,
  isFunctionExpression,
  isNewExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { afterTheArguments, forNoArgument } from '../sequence/moved.js';
import { peek } from './peek.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  absentLiteral,
  isOptional,
  optionalAbsence,
  knownPresence,
  logicalTypeKey as typeKey,
  optionalInner,
  optionalT,
  presentFlagOf,
  valueOf,
} from '../optional.js';
import { optionalHelper } from '../optional/helpers.js';
import { readsOnce } from './optional-values/operands.js';
import { absentTagOf, unionAbsence, unionMembers, unionT, isUnion } from '../union/registry.js';
import { tagsLeft } from '../union/read.js';
import { underAssertions } from '../narrowing/absent-sources.js';
import { isPlainValue } from '../sequence/late-defaults.js';
import { definedPart } from '../union/widen.js';
import { hasEffect, isMath, isWrite } from './hoist-order.js';
import { accessorWrites } from '../object-reference.js';
import { mayRun } from '../object-reference/members.js';
import { fileFunction, rootOf, writeTargets } from '../object-reference/places.js';
import { Reader } from '../source-types.js';
import { pushDiag } from './push-diag.js';
import { defaultInScope } from './default-readers.js';
import { declaresParamDefault, noteFilledCall, paramDefault } from './param-defaults.js';

function takesDefault(decl: FuncDecl, index: number): boolean {
  const want = decl.params[index]?.type;
  return want !== undefined && !isOptional(want) && declaresParamDefault(decl, index);
}

const skipParens = (x: Expression): Expression =>
  isParenthesizedExpression(x) ? skipParens(x.expression) : x;

const armIsAbsent = (x: Expression): boolean => {
  const inner = skipParens(x);
  return isConditionalExpression(inner)
    ? armIsAbsent(inner.whenTrue) || armIsAbsent(inner.whenFalse)
    : absentLiteral(inner) === 1;
};

export function picksAValue(x: Expression): boolean {
  const inner = skipParens(x);
  if (isNonNullExpression(inner)) return picksAValue(inner.expression);
  if (isConditionalExpression(inner)) return !armIsAbsent(inner);
  return isBinaryExpression(inner) && inner.operatorToken.kind === SyntaxKind.QuestionQuestionToken;
}

const mayHoldOptional = (x: Expression): boolean =>
  isCallExpression(x) ||
  isConditionalExpression(x) ||
  isPropertyAccessExpression(x) ||
  isElementAccessExpression(x);

function peekedType(
  arg: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  return scope.withHoisting(true, () => peek(arg, sourceFile, scope))?.type;
}

function mayBeUndefined(arg: Expression, sourceFile: SourceFile, scope: LoweringScope): boolean {
  const written = underAssertions(arg);
  const literal = absentLiteral(written);
  if (literal !== undefined) return literal === 1;
  if (isConditionalExpression(written))
    return (
      mayBeUndefined(written.whenTrue, sourceFile, scope) ||
      mayBeUndefined(written.whenFalse, sourceFile, scope)
    );
  const own = peekedType(written, sourceFile, scope);
  if (own === undefined) return true;
  if (!isUnion(own)) return ((optionalAbsence(own) ?? 0) & 1) !== 0;
  const tag = absentTagOf(own, 'undefined');
  return tag !== undefined && ((tagsLeft(own, written, scope) ?? ~0) & (1 << tag)) !== 0;
}

export function optionalForDefault(
  arg: Expression,
  decl: FuncDecl,
  index: number,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  if (!takesDefault(decl, index)) return undefined;
  const want = decl.params[index]!.type;
  const written = skipParens(arg);
  if (isConditionalExpression(written) && armIsAbsent(written))
    return isUnion(want) ? unionT(unionMembers(want)!, unionAbsence(want) | 1) : optionalT(want, 1);
  let held: ShaderType | undefined;
  if (isIdentifier(written)) held = scope.resolve(written.text)?.type;
  else if (mayHoldOptional(written)) held = peekedType(arg, sourceFile, scope);
  if (held !== undefined && definedPart(held, want, arg, scope) !== undefined)
    return mayBeUndefined(arg, sourceFile, scope) ? held : undefined;
  const inner = optionalInner(held);
  return inner !== undefined && typeKey(inner) === typeKey(want) ? held : undefined;
}

export const reachesDefault = (value: Expr, at: Filling): boolean => {
  if (!takesDefault(at.decl, at.index)) return false;
  const want = at.decl.params[at.index]!.type;
  const inner = optionalInner(value.type);
  return inner === undefined
    ? definedPart(value.type, want, at.arg, at.scope) !== undefined &&
        mayBeUndefined(at.arg, at.sourceFile, at.scope)
    : typeKey(inner) === typeKey(want);
};

export interface Filling {
  readonly decl: FuncDecl;
  readonly index: number;
  readonly arg: Expression;
  readonly value?: Expr | undefined;
  readonly later: readonly Expression[];
  readonly shown: string;
  readonly scope: LoweringScope;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
}

function holdsOp(x: Expr, ops: ReadonlySet<Expr['op']>): boolean {
  let found = false;
  eachExpr(x, (e) => {
    if (ops.has(e.op)) found = true;
  });
  return found;
}

const STATE_OPS: ReadonlySet<Expr['op']> = new Set(['call', 'varref', 'member', 'index', 'param']);
const CALL_OPS: ReadonlySet<Expr['op']> = new Set(['call']);

function refuse(at: Filling, message: string): null {
  pushDiag(at.diagnostics, at.sourceFile, at.arg, message, TS_CODES.UNSUPPORTED);
  return null;
}

function staysInItsPlace(at: Filling): boolean {
  const { params } = at.decl;
  return isUnion(params[at.index]!.type) && !params.every((p) => isPlainValue(p.type));
}

function mayChange(x: Node, scope: LoweringScope): boolean {
  if (isAsExpression(x)) return mayChange(x.expression, scope);
  if (isArrowFunction(x) || isFunctionExpression(x)) return false;
  if (isWrite(x) || isNewExpression(x) || x.kind === SyntaxKind.ThisKeyword) return true;
  if (isPropertyAccessExpression(x)) {
    return !isMath(x.expression) && !isCallersValue(x.expression, scope);
  }
  if (isElementAccessExpression(x)) {
    return !isCallersValue(x.expression, scope) || mayChange(x.argumentExpression, scope);
  }
  if (isCallExpression(x)) {
    return !isBuiltin(x.expression, scope) || x.arguments.some((a) => mayChange(a, scope));
  }
  if (isIdentifier(x)) {
    if (x.text === 'undefined' || isCallersValue(x, scope)) return false;
    return scope.resolve(x.text)?.mutable !== false;
  }
  return x.forEachChild((c) => mayChange(c, scope) || undefined) === true;
}

function isCallersValue(x: Node, scope: LoweringScope): boolean {
  const held = isIdentifier(x) ? scope.resolve(x.text) : undefined;
  if (held === undefined || (held.kind !== 'param' && held.kind !== 'local')) return false;
  return isPlainValue(held.type);
}

function isBuiltin(callee: Node, scope: LoweringScope): boolean {
  if (isPropertyAccessExpression(callee)) return isMath(callee.expression);
  if (!isIdentifier(callee)) return false;
  return scope.resolveCallee(callee.text) === undefined && scope.resolve(callee.text) === undefined;
}

function runsWritingAccessor(x: Node, sourceFile: SourceFile, seen = new Set<Node>()): boolean {
  if (isPropertyAccessExpression(x)) {
    if (accessorWrites(x, sourceFile)) return true;
    const getters = mayRun(x.expression, x.name.text, 'get', new Reader(sourceFile));
    for (const { body } of getters) {
      if (body === undefined || seen.has(body)) continue;
      seen.add(body);
      if (writesOutside(body, sourceFile, seen)) return true;
    }
  }
  return x.forEachChild((c) => runsWritingAccessor(c, sourceFile, seen) || undefined) === true;
}

function writesOutside(body: Node, sourceFile: SourceFile, seen: Set<Node>): boolean {
  const locals = new Set<string>();
  const walk = (n: Node): boolean => {
    if (isVariableDeclaration(n) && isIdentifier(n.name)) locals.add(n.name.text);
    if (writeTargets(n).some((t) => !locals.has(rootOf(t)?.name.text ?? ''))) return true;
    if (isCallExpression(n) && fileFunction(n) !== undefined) return true;
    return n.forEachChild((c) => walk(c) || undefined) === true;
  };
  return walk(body) || runsWritingAccessor(body, sourceFile, seen);
}

function refuseEarlyRead(at: Filling, fallback: Expr): boolean {
  const narrower = staysInItsPlace(at) && holdsOp(fallback, CALL_OPS);
  const moves =
    absentLiteral(at.arg) !== undefined
      ? hasEffect
      : (x: Expression) =>
          (narrower ? mayChange(x, at.scope) : hasEffect(x)) ||
          runsWritingAccessor(x, at.sourceFile);
  if (!holdsOp(fallback, STATE_OPS) || !at.later.some(moves)) return false;
  const text = (x: Expression): string => `"${x.getText(at.sourceFile)}"`;
  const first = absentLiteral(at.arg) === undefined ? [at.arg] : [];
  const moved = [...first, ...at.later.filter(moves)].map(text).join(' and ');
  refuse(
    at,
    `The default of "${at.decl.params[at.index]!.name}" of "${at.shown}" reads a value that a later ` +
      `argument may change, and it would be read before that argument runs: that is not supported ` +
      `yet (change 0162). Take ${moved} in a const first, in the written order.`,
  );
  return true;
}

export function writtenDefault(
  at: Filling,
  owner: FuncDecl | undefined,
  node: Node,
): Expr | null | undefined {
  if (at.value !== undefined && knownPresence(at.value) !== false) return undefined;
  if (absentLiteral(at.arg) !== 1 || !takesDefault(at.decl, at.index)) return undefined;
  const filled = paramDefault(at.decl, at.index, (n) => at.scope.structByName(n));
  if (filled === undefined) return undefined;
  if (refuseEarlyRead(at, filled)) return null;
  if (owner !== undefined) noteFilled(filled, owner, node);
  return forNoArgument(defaultInScope(at.decl, at.index, at.scope)!);
}

export function noteFilled(filled: Expr, owner: FuncDecl, node: Node): void {
  eachExpr(filled, (e) => {
    if (e.op === 'call' && e.declRef !== undefined) noteFilledCall(owner, e.fn, node);
  });
}

export function valueOrDefault(value: Expr, at: Filling): Expr | null | undefined {
  const want = at.decl.params[at.index]!.type;
  const fallback = paramDefault(at.decl, at.index, (n) => at.scope.structByName(n));
  if (fallback === undefined) return undefined;
  const union = definedPart(value.type, want, at.arg, at.scope);
  const picked = (v: Expr, d: Expr): Expr => ({
    op: 'select',
    type: want,
    cond: union ? union.isDefined(v) : presentFlagOf(v),
    ifTrue: union ? union.value(v) : valueOf(v, want),
    ifFalse: d,
  });
  const read = defaultInScope(at.decl, at.index, at.scope)!;
  const isName = isIdentifier(at.arg) || value.op === 'param';
  const isOrderedLater = union === undefined ? isName : !staysInItsPlace(at);
  if (!isOrderedLater && refuseEarlyRead(at, fallback)) return null;
  if (isName || readsOnce(value)) return afterTheArguments(picked(value, read));
  if (union !== undefined && at.scope.canHoist()) {
    const held = at.scope.hoistTemp('_opt', value, at.arg);
    return afterTheArguments(picked(held, read));
  }
  if (holdsOp(fallback, CALL_OPS)) {
    const written = at.arg.getText(at.sourceFile);
    return refuse(
      at,
      `"${written}" may be undefined, and the default of "${at.decl.params[at.index]!.name}" of ` +
        `"${at.shown}" calls a function: that is not supported yet (change 0162) for a value that ` +
        `is not a name. Take it in a const first, "const v = ${written};", and pass "v".`,
    );
  }
  return afterTheArguments(optionalHelper('or', [value, read], ([v, d]) => picked(v!, d!)));
}
