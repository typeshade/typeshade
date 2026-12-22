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

const heldValue = (e: Expr): number | undefined => {
  if (e.op !== 'lit' || typeof e.value !== 'number') return undefined;
  const held = Math.fround(e.value);
  return Number.isFinite(held) && !Object.is(held, -0) ? held : undefined;
};

function constantRead(e: Expr): Expr {
  const lit = abstractLiteralOf(e);
  return lit !== undefined && heldValue(lit) !== undefined ? lit : e;
}

const holdsRemainder = (e: Expr): boolean =>
  (e.op === 'binop' && (e.bop === '%' || holdsRemainder(e.a) || holdsRemainder(e.b))) ||
  (e.op === 'unop' && holdsRemainder(e.a));

const leafAs =
  (mark: (lit: Expr) => Expr) =>
  (e: Expr): Expr => {
    const lit = constantRead(e);
    return lit.op === 'lit' && typeof lit.value === 'number' ? mark({ ...lit }) : lit;
  };

const roundedAtEachStep = leafAs(typedFloatLit);
const roundedOnce = leafAs((lit) => lit);

function everyTargetAgrees(e: Expr, held: number): boolean {
  return (
    !holdsRemainder(e) &&
    [roundedAtEachStep, roundedOnce].every((leaf) => heldValue(foldedTree(e, leaf)) === held)
  );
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
