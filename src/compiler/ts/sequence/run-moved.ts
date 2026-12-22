import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { bind } from './names.js';
import { groupMoved, writesOfPending } from './pending.js';
import { hasWrite, readsAny, stmtWrites, type Fn } from './writes.js';

export function runMoved(names: readonly (string | undefined)[], out: Stmt[], fn: Fn): void {
  for (const name of names) {
    const moved = name === undefined ? undefined : fn.pending.get(name);
    if (moved === undefined) continue;
    for (const [other, m] of fn.pending) {
      if (other === name) break;
      if (!m.referenced && m.unit === moved.unit) runMoved([other], out, fn);
    }
    fn.pending.delete(moved.name);
    const [declared, ...rest] = moved.statements;
    const inner: Stmt[] = [];
    for (const s of rest.length > 0 ? rest : [declared!]) fn.runStatement(s, inner);
    if (rest.length > 0) inner.splice(-1, 0, declared!);
    out.push(...inner);
  }
}

export function heldAcross(a: Expr, conditional: readonly string[], out: Stmt[], fn: Fn): Expr {
  if (conditional.length === 0) return a;
  const held = hasWrite(a, fn) || readsAny(a, writesOfPending(conditional, fn), fn);
  const r = held ? bind(a, out, fn) : a;
  runMoved(conditional, out, fn);
  return r;
}

const isStore = (s: Stmt): boolean => s.s === 'assign' || s.s === 'assignOp';

export function waitForMoved(run: readonly Stmt[], out: Stmt[], fn: Fn): readonly Stmt[] {
  if (!run.slice(0, -1).some(isStore) && !run.some((s) => stmtWrites(s, fn))) return run;
  const { moved, owners } = groupMoved(run, fn);
  for (const m of moved) fn.pending.set(m.name, m);
  const firstUsed = moved.findIndex((m) => m.referenced);
  const unused = firstUsed < 0 ? moved : moved.slice(0, firstUsed);
  runMoved(
    unused.map((m) => m.name),
    out,
    fn,
  );
  return owners;
}
