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
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { afterTheArguments, forNoArgument } from '../sequence/moved.js';
import { peek } from './peek.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  absentLiteral,
  isOptional,
  knownPresence,
  logicalTypeKey as typeKey,
  optionalInner,
  optionalT,
  presentFlagOf,
  presentOf,
  valueOf,
} from '../optional.js';
import { optionalHelper } from '../optional/helpers.js';
import { refuseOptionalUse } from './optional-values.js';
import { readsOnce } from './optional-values/operands.js';
import { hasEffect } from './hoist-order.js';
import { pushDiag } from './push-diag.js';
import { defaultInScope } from './default-readers.js';
import {
  absentRefusalOf,
  declaresParamDefault,
  noteFilledCall,
  paramDefault,
} from './param-defaults.js';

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
  if (isConditionalExpression(written) && armIsAbsent(written)) return optionalT(want, 1);
  let held: ShaderType | undefined;
  if (isIdentifier(written)) held = scope.resolve(written.text)?.type;
  else if (mayHoldOptional(written)) held = peekedType(arg, sourceFile, scope);
  const inner = optionalInner(held);
  return inner !== undefined && typeKey(inner) === typeKey(want) ? held : undefined;
}

export const reachesDefault = (value: Expr, decl: FuncDecl, index: number): boolean => {
  const inner = optionalInner(value.type);
  return (
    takesDefault(decl, index) &&
    inner !== undefined &&
    typeKey(inner) === typeKey(decl.params[index]!.type)
  );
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

function refuseEarlyRead(at: Filling, fallback: Expr): boolean {
  if (!holdsOp(fallback, STATE_OPS) || !at.later.some(hasEffect)) return false;
  const text = (x: Expression): string => `"${x.getText(at.sourceFile)}"`;
  const first = absentLiteral(at.arg) === undefined ? [at.arg] : [];
  const moved = [...first, ...at.later.filter(hasEffect)].map(text).join(' and ');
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
  const picked = (v: Expr, d: Expr): Expr => ({
    op: 'select',
    type: want,
    cond: presentFlagOf(v),
    ifTrue: valueOf(v, want),
    ifFalse: d,
  });
  const read = defaultInScope(at.decl, at.index, at.scope)!;
  if (isIdentifier(at.arg) || value.op === 'param') return afterTheArguments(picked(value, read));
  if (refuseEarlyRead(at, fallback)) return null;
  if (readsOnce(value)) return afterTheArguments(picked(value, read));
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

export function upcastArgument(
  value: Expr,
  want: ShaderType,
  arg: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
): Expr {
  const inner = optionalInner(want);
  if (inner === undefined || isOptional(value.type))
    return readonlyClassUpcast(value, want, arg, scope, sourceFile);
  const base = readonlyClassUpcast(value, inner, arg, scope, sourceFile);
  return typeKey(base.type) === typeKey(inner) ? presentOf(want, base) : value;
}

const isPresent = (e: Expr): boolean =>
  e.op === 'select' ? isPresent(e.ifTrue) && isPresent(e.ifFalse) : knownPresence(e) === true;

export function refusesAbsent(
  decl: FuncDecl,
  index: number,
  value: Expr,
  arg: Expression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!isOptional(decl.params[index]!.type))
    return refuseOptionalUse(value, arg, sourceFile, diagnostics);
  const sentence = absentRefusalOf(decl, index);
  if (sentence === undefined || !isOptional(value.type) || isPresent(value)) return false;
  pushDiag(diagnostics, sourceFile, arg, sentence, TS_CODES.UNSUPPORTED);
  return true;
}
