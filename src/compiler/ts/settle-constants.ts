import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../core/ir/visit.js';
import { abstractLiteralOf } from './abstract-const.js';
import { foldedTree } from './fold-numeric-lit.js';
import { settleLargeZeros } from './large-zero/settle.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { holdsConversion, typedFloatLit } from './typed-float-lit.js';

const heldValue = (e: Expr): number | undefined => {
  if (e.op !== 'lit' || typeof e.value !== 'number') return undefined;
  const held = Math.fround(e.value);
  return Number.isFinite(held) ? held : undefined;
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
    [roundedAtEachStep, roundedOnce].every((leaf) =>
      Object.is(heldValue(foldedTree(e, leaf)), held),
    )
  );
}

const readsConversion = (e: Expr): boolean =>
  holdsConversion(e) ||
  (e.op === 'unop' && readsConversion(e.a)) ||
  (e.op === 'binop' && (readsConversion(e.a) || readsConversion(e.b)));

class Settler {
  changed = false;

  constructor(private readonly keeps: (e: Expr) => boolean = () => false) {}

  readonly expr = (e: Expr): Expr => {
    if (this.keeps(e)) return e;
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

function settled<T>(node: T, settle: (settler: Settler) => T, settler = new Settler()): T {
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
    const keepsConversions = new Settler((e) => e.op === 'binop' && readsConversion(e));
    consts[i] = settled(
      c,
      (settler) => ({ ...c, valueExpr: settler.expr(init) }),
      keepsConversions,
    );
  });
  const settledVars = vars.map((v) => {
    const init = v.init;
    return init === undefined ? v : settled(v, (settler) => ({ ...v, init: settler.expr(init) }));
  });
  return settleLargeZeros(funcs, consts, settledVars);
}
