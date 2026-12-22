import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { peekingReads } from '../abstract-const.js';
import type { LoweringScope } from '../context.js';
import {
  absentLiteral,
  isOptional,
  logicalTypeKey as typeKey,
  optionalInner,
  optionalT,
  presentFlagOf,
  valueOf,
} from '../optional.js';
import { optionalHelper } from '../optional/helpers.js';
import { readsOnce } from './optional-values/operands.js';
import { hasEffect } from './hoist-order.js';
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
  const mark = scope.hoistMark();
  const value = scope.withHoisting(true, () =>
    peekingReads(() => scope.lower.expression(arg, sourceFile, scope, [])),
  );
  scope.takeHoisted(mark);
  return value?.type;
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

const STATE_OPS: ReadonlySet<Expr['op']> = new Set(['call', 'varref', 'member', 'index', 'param']);

function readsEarly(fallback: Expr, later: readonly Expression[]): boolean {
  let state = false;
  eachExpr(fallback, (e) => {
    if (STATE_OPS.has(e.op)) state = true;
  });
  return state && later.some(hasEffect);
}

export function writtenDefault(
  arg: Expression,
  later: readonly Expression[],
  decl: FuncDecl,
  index: number,
  scope: LoweringScope,
  owner: FuncDecl | undefined,
  node: Node,
): Expr | undefined {
  if (absentLiteral(arg) !== 1 || !takesDefault(decl, index)) return undefined;
  const filled = paramDefault(decl, index, (n) => scope.structByName(n));
  if (filled !== undefined && readsEarly(filled, later)) return undefined;
  if (filled !== undefined && owner !== undefined) noteFilled(filled, owner, node);
  return filled;
}

export function noteFilled(filled: Expr, owner: FuncDecl, node: Node): void {
  eachExpr(filled, (e) => {
    if (e.op === 'call' && e.declRef !== undefined) noteFilledCall(owner, e.fn, node);
  });
}

export function valueOrDefault(
  value: Expr,
  decl: FuncDecl,
  index: number,
  later: readonly Expression[],
  scope: LoweringScope,
): Expr | undefined {
  const want = decl.params[index]!.type;
  const fallback = paramDefault(decl, index, (n) => scope.structByName(n));
  if (fallback === undefined) return undefined;
  const picked = (v: Expr, d: Expr): Expr => ({
    op: 'select',
    type: want,
    cond: presentFlagOf(v),
    ifTrue: valueOf(v, want),
    ifFalse: d,
  });
  if (readsOnce(value)) return picked(value, fallback);
  if (readsEarly(fallback, later)) return value;
  let calls = false;
  eachExpr(fallback, (e) => {
    if (e.op === 'call') calls = true;
  });
  return calls ? value : optionalHelper('or', [value, fallback], ([v, d]) => picked(v!, d!));
}
