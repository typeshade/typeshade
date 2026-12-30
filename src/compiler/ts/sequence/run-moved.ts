import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, mapChildren } from '../../../core/ir/visit.js';
import { isHeld, runsFirst } from './moved.js';
import { bind } from './names.js';
import { groupMoved, writesOfPending } from './pending.js';
import { hasEffect, readsAny, stmtWriteNames, type Fn } from './writes.js';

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

function withValues(e: Expr, values: ReadonlyMap<string, Expr>): Expr {
  if (e.op === 'varref') return values.get(e.name) ?? e;
  return mapChildren(e, (c) => withValues(c, values));
}

export function afterItsOperands(e: Expr, out: Stmt[], fn: Fn): Expr {
  const names = runsFirst(e);
  const read = new Set<string>();
  eachExpr(e, (x) => {
    if (x.op === 'varref') read.add(x.name);
  });
  const inline = new Map<string, Expr>();
  for (const [i, name] of names.entries()) {
    const operand = fn.pending.get(name);
    const [only] = operand?.statements ?? [];
    if (only?.s !== 'let' || !isHeld(only)) {
      runMoved([name], out, fn);
      continue;
    }
    fn.pending.delete(name);
    fn.runStatement(only, out);
    const last = out.at(-1);
    if (last?.s !== 'let' || last.name !== name) continue;
    if (!read.has(name) || operand!.shared || hasEffect(last.expr, fn)) continue;
    if (readsAny(last.expr, writesOfPending(names.slice(i + 1), fn), fn)) continue;
    out.pop();
    inline.set(name, last.expr);
  }
  return inline.size === 0 ? e : withValues(e, inline);
}

export function heldAcross(a: Expr, conditional: readonly string[], out: Stmt[], fn: Fn): Expr {
  if (conditional.length === 0) return a;
  const held = hasEffect(a, fn) || readsAny(a, writesOfPending(conditional, fn), fn);
  const r = held ? bind(a, out, fn) : a;
  runMoved(conditional, out, fn);
  return r;
}

const isStore = (s: Stmt): boolean => s.s === 'assign' || s.s === 'assignOp';

export function waitForMoved(run: readonly Stmt[], out: Stmt[], fn: Fn): readonly Stmt[] {
  if (
    !run.slice(0, -1).some(isStore) &&
    !run.some((s) => stmtWriteNames(s, fn).size > 0 || isHeld(s))
  )
    return run;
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
