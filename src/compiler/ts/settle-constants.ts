import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../core/ir/visit.js';
import { abstractLiteralOf } from './abstract-const.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { settleLargeZeros } from './large-zero/settle.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { typedFloatLit } from './typed-float-lit.js';

function foldedTree(e: Expr, leaf: (e: Expr) => Expr): Expr {
  return e.op === 'binop' || e.op === 'unop'
    ? foldNumericLit(mapChildren(e, (c) => foldedTree(c, leaf)))
    : leaf(e);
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
  e.op === 'lit' && typeof e.value === 'number' && Number.isFinite(Math.fround(e.value))
    ? Math.fround(e.value)
    : undefined;

function everyTargetAgrees(e: Expr, held: number): boolean {
  return [roundedAtEachStep, roundedOnce].every((leaf) => heldValue(foldedTree(e, leaf)) === held);
}

class Settler {
  changed = false;

  readonly expr = (e: Expr): Expr => {
    if (e.op === 'binop' && typeKey(e.type) === 'f32') {
      const value = foldedTree(e, constantRead);
      const held = heldValue(value);
      if (held !== undefined) {
        if (everyTargetAgrees(e, held)) return e;
        this.changed = true;
        return value;
      }
    }
    return mapChildren(e, this.expr);
  };

  readonly stmt = (s: Stmt): Stmt => mapStmtExpr(s, this.expr, this.stmt);
}

function settled<T>(node: T, settle: (settler: Settler) => T): T {
  const settler = new Settler();
  const next = settle(settler);
  return settler.changed ? next : node;
}

function settleBody(f: FuncDecl): void {
  const body = f.body.map((s) => settled(s, (settler) => settler.stmt(s)));
  if (body.some((s, i) => s !== f.body[i])) (f as { body: readonly Stmt[] }).body = body;
}

export function settleConstants(
  funcs: FuncDecl[],
  consts: ConstDecl[],
  vars: readonly ModuleVarDecl[],
): ModuleVarDecl[] {
  funcs.forEach(settleBody);
  consts.forEach((c, i) => {
    const init = c.valueExpr;
    if (init === undefined) return;
    consts[i] = settled(c, (settler) => ({ ...c, valueExpr: settler.expr(init) }));
  });
  const settledVars = vars.map((v) => {
    const init = v.init;
    return init === undefined ? v : settled(v, (settler) => ({ ...v, init: settler.expr(init) }));
  });
  return settleLargeZeros(funcs, consts, settledVars);
}
