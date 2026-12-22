import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { targetRoot } from '../../../core/passes/opt/expr-utils/roots.js';

type Call = Expr & { op: 'call' };

const namesIn = (e: Expr, out: Set<string>): void =>
  eachExpr(e, (x) => {
    if (x.op === 'param' || x.op === 'varref') out.add(x.name);
  });

function writtenBy(call: Call, out: Set<string>): void {
  call.declRef?.params.forEach((p, i) => {
    const arg = call.args[i];
    const root = p.mode === 'inout' && arg !== undefined ? targetRoot(arg) : undefined;
    if (root !== undefined) out.add(root);
  });
}

const meets = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((name) => b.has(name));

export function movesPastItsOperands(st: Stmt, loops: (e: Expr) => FuncDecl | undefined): Call[] {
  const out: Call[] = [];
  const read = new Set<string>();
  const written = new Set<string>();
  const moves = (e: Call, fn: FuncDecl, conditional: boolean): boolean => {
    const uses = new Set<string>();
    const writes = new Set<string>();
    namesIn(e, uses);
    for (const s of fn.body) eachStmtExpr(s, (x) => namesIn(x, uses));
    writtenBy(e, writes);
    return (conditional && writes.size > 0) || meets(read, writes) || meets(written, uses);
  };
  const visit = (e: Expr, conditional: boolean): void => {
    const fn = e.op === 'call' ? loops(e) : undefined;
    if (e.op === 'call' && fn !== undefined && moves(e, fn, conditional)) out.push(e);
    mapChildren(e, (c) => {
      const chosen = (e.op === 'select' && c !== e.cond) || (e.op === 'logical' && c === e.b);
      visit(c, conditional || chosen);
      return c;
    });
    if (e.op === 'param' || e.op === 'varref') read.add(e.name);
    if (e.op === 'call') writtenBy(e, written);
  };
  if (st.s === 'if') st.arms.forEach((a, i) => visit(a.cond, i > 0));
  else if (st.s === 'assign' && (st.target.op === 'varref' || st.target.op === 'param'))
    visit(st.expr, false);
  else
    eachStmtExpr(
      st,
      (e) => visit(e, false),
      () => {},
    );
  return out;
}
