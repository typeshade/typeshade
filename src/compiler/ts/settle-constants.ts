import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../core/ir/visit.js';
import { abstractLiteralOf } from './abstract-const.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { settleLargeZeros } from './large-zero/settle.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { typedFloatLit } from './typed-float-lit.js';

function withLeaves(e: Expr, leaf: (e: Expr) => Expr): Expr {
  return e.op === 'binop' || e.op === 'unop' ? mapChildren(e, (c) => withLeaves(c, leaf)) : leaf(e);
}

const constantRead = (e: Expr): Expr => abstractLiteralOf(e) ?? e;

const leafAs =
  (mark: (lit: Expr) => Expr) =>
  (e: Expr): Expr => {
    const lit = constantRead(e);
    return lit.op === 'lit' && typeof lit.value === 'number' ? mark({ ...lit }) : lit;
  };

const roundedAtEachStep = leafAs(typedFloatLit);
const roundedOnce = leafAs((lit) => lit);

const heldValue = (e: Expr): number | undefined =>
  e.op === 'lit' && typeof e.value === 'number' ? Math.fround(e.value) : undefined;

function everyTargetAgrees(e: Expr, value: Expr): boolean {
  return [roundedAtEachStep, roundedOnce].every(
    (leaf) => heldValue(foldNumericLit(withLeaves(e, leaf))) === heldValue(value),
  );
}

function settledExpr(e: Expr): Expr {
  if (e.op === 'binop' && typeKey(e.type) === 'f32') {
    const value = foldNumericLit(withLeaves(e, constantRead));
    if (value.op === 'lit') return everyTargetAgrees(e, value) ? e : value;
  }
  return mapChildren(e, settledExpr);
}

const settledStmt = (s: Stmt): Stmt => mapStmtExpr(s, settledExpr, settledStmt);

export function settleConstants(
  funcs: FuncDecl[],
  consts: ConstDecl[],
  vars: readonly ModuleVarDecl[],
): ModuleVarDecl[] {
  funcs.forEach((f, i) => (funcs[i] = { ...f, body: f.body.map(settledStmt) }));
  consts.forEach((c, i) => {
    if (c.valueExpr !== undefined) consts[i] = { ...c, valueExpr: settledExpr(c.valueExpr) };
  });
  const settled = vars.map((v) => (v.init === undefined ? v : { ...v, init: settledExpr(v.init) }));
  return settleLargeZeros(funcs, consts, settled);
}
