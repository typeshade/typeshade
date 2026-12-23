// ═══ Shader DSL — WGSL pre-emit transform pass ═══
//
// Lowers IR Exprs that the WGSL backend cannot emit directly into a shape
// the existing emitter understands. Today the only such Expr is `matchExpr`
// (Phase 2.5 US-001) — the wgsl backend has no native multi-arm conditional
// EXPRESSION; WGSL only has `switch` as a STATEMENT. The lowering hoists a
// `var _mr_N` slot + `Stmt.switch` where the expression is evaluated
// (`hoist-in-place.ts`) and rewrites the matchExpr position into a varref to the slot.
//
// `emitModule()` runs this pass first so the rest of the emitter stays
// matchExpr-unaware. The architect's rev-2 decision (ralplan step 3) keeps
// `emitExpr()` signature stable — no parent-context threading.

import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { namesVisibleIn } from './fresh-names.js';
import { hoistInPlace } from './hoist-in-place.js';
import { effectsOf } from './hoist-in-place/operands.js';
import { collectiveFunctions, holdsCollective, mustStayConditional } from './select-composite.js';

function containsMatch(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'matchExpr') found = true;
  });
  return found;
}

function statementHolds(s: Stmt): boolean {
  let found = false;
  eachStmtExpr(s, (e) => {
    if (containsMatch(e)) found = true;
  });
  return found;
}

function refuseMatchInHeader(s: Stmt): void {
  eachStmtExpr(s, () => {}, refuseMatchInHeader);
  if (s.s !== 'for') return;
  if (containsMatch(s.cond) || statementHolds(s.init) || statementHolds(s.update))
    throw new Error(
      'typeshade: matchExpr in a for-loop header (init/cond/update) is not lowerable — hoisting evaluates it once instead of per-iteration. Compute it into a var inside the loop body (or before the loop if truly invariant).',
    );
}

/** Rewrites every `matchExpr` in a module into a form the backends can emit: a hoisted
 *  variable assigned from a `switch` statement, placed where the expression is evaluated: before
 *  its statement, or inside the branch that reaches it. WGSL and GLSL have `switch` only as a statement, so a multi-arm
 *  conditional expression cannot be emitted in place.
 *
 *  {@link emitModule} runs this pass automatically, so a shader author never calls it. It is
 *  exported for tests and for hosts that drive the emit pipeline step by step. The pass
 *  rebuilds every node it touches, so the returned module does not share node identity with
 *  the authored one and diagnostics cannot map its nodes back to authored source
 *  locations. Run {@link validate} and `diagnose()` on the module before this pass.
 *
 *  @param m The module to rewrite. It is not modified.
 *  @returns A new module whose function bodies contain no `matchExpr`.
 *  @throws {Error} When a `matchExpr` appears in a `for` loop header (the init, condition or
 *    update part). Hoisting it out of the header would evaluate it once where the loop
 *    evaluates it on every iteration. Compute the value into a `var` inside the loop body, or
 *    before the loop when it does not depend on the loop variable.
 *
 *  @internal
 */
export function lowerModule(m: ModuleDecl): ModuleDecl {
  if (!m.funcs.some((f) => f.body.some(statementHolds))) return m;
  const declared = new Set(m.funcs.map((f) => f.name));
  const collective = collectiveFunctions(m);
  const effects = effectsOf(m);
  const conditional = (e: Expr): boolean => mustStayConditional(e, declared, effects);
  const needsStatement = (e: Expr): boolean => {
    if (e.op === 'matchExpr') return true;
    if (e.op !== 'select' || e.cond.type.kind !== 'scalar') return false;
    const arms = [e.ifTrue, e.ifFalse];
    return (
      arms.some((arm) => containsMatch(arm) && conditional(arm)) &&
      !arms.some((arm) => holdsCollective(arm, collective))
    );
  };
  const lowerFunc = (f: FuncDecl): FuncDecl => {
    f.body.forEach(refuseMatchInHeader);
    const taken = namesVisibleIn(m, f);
    let slots = 0;
    const freshName = (): string => {
      let name = `_mr_${String(slots++)}`;
      while (taken.has(name)) name = `_mr_${String(slots++)}`;
      return name;
    };
    const rules = { effects, needsStatement, mustStayConditional: conditional, freshName };
    return { ...f, body: hoistInPlace(f.body, rules) };
  };
  return { ...m, funcs: m.funcs.map(lowerFunc) };
}
