import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import {
  bodyAccesses,
  byReference,
  callAccesses,
  indicesOf,
  meet,
  noAccesses,
  placeOf,
} from './kernel-access.js';

type Call = Expr & { op: 'call' };

export function movesPastItsOperands(st: Stmt, loops: (e: Expr) => FuncDecl | undefined): Call[] {
  const out: Call[] = [];
  let staying = noAccesses();
  const moves = (e: Call, conditional: boolean): boolean => {
    const { reads, writes } = callAccesses(e);
    return (
      (conditional && writes.length > 0) ||
      meet(staying.reads, writes) ||
      meet(staying.writes, [...reads, ...writes])
    );
  };
  const visit = (e: Expr, conditional: boolean): void => {
    if (e.op === 'call' && loops(e) !== undefined) {
      if (moves(e, conditional)) out.push(e);
      const before = staying;
      staying = { reads: [...before.reads], writes: [...before.writes] };
      for (const a of e.args) visit(a, conditional);
      staying = before;
      return;
    }
    const place = placeOf(e);
    if (place !== undefined) {
      for (const k of indicesOf(e)) visit(k, conditional);
      staying.reads.push(place);
      return;
    }
    if (e.op === 'call') {
      e.args.forEach((a, i) => {
        const parts = byReference(e, i) === undefined ? [a] : indicesOf(a);
        for (const part of parts) visit(part, conditional);
      });
      const { reads, writes } = bodyAccesses(e);
      staying.reads.push(...reads);
      staying.writes.push(...writes);
      return;
    }
    mapChildren(e, (c) => {
      const chosen = (e.op === 'select' && c !== e.cond) || (e.op === 'logical' && c === e.b);
      visit(c, conditional || chosen);
      return c;
    });
  };
  if (st.s === 'if') st.arms.forEach((a, i) => visit(a.cond, i > 0));
  else if (st.s === 'assign') {
    for (const k of indicesOf(st.target)) visit(k, false);
    visit(st.expr, false);
  } else
    eachStmtExpr(
      st,
      (e) => visit(e, false),
      () => {},
    );
  return out;
}
