import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { orderedTemp } from '../../../core/ir/ordered-temp.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { Fn } from './writes.js';

export function fresh(fn: Fn): string {
  for (;;) {
    const name = `_seq${fn.next++}`;
    if (!fn.taken.has(name)) {
      fn.taken.add(name);
      return name;
    }
  }
}

export function bind(e: Expr, out: Stmt[], fn: Fn): Expr {
  const name = fresh(fn);
  const span = e.op === 'call' ? e.span : undefined;
  const temp: Stmt = { s: 'let', name, expr: e, ...(span !== undefined && { span }) };
  out.push(orderedTemp(temp));
  return { op: 'varref', type: e.type, name };
}

export function keepObject(e: Expr, out: Stmt[], fn: Fn): Expr {
  const name = fresh(fn);
  out.push(orderedTemp({ s: 'var', name, type: e.type, init: e }));
  return { op: 'varref', type: e.type, name };
}

export const same = (a: readonly Expr[], b: readonly Expr[]): boolean =>
  a.every((x, i) => x === b[i]);

export function noteNames(s: Stmt, taken: Set<string>): void {
  const see = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'varref' || x.op === 'param') taken.add(x.name);
    });
  switch (s.s) {
    case 'let':
      see(s.expr);
      return;
    case 'var':
      if (s.init !== undefined) see(s.init);
      return;
    case 'assign':
    case 'assignOp':
      see(s.target);
      see(s.expr);
      return;
    case 'call':
      see(s.expr);
      return;
    case 'return':
      if (s.expr !== undefined) see(s.expr);
      return;
    case 'if':
      for (const a of s.arms) {
        see(a.cond);
        for (const b of a.body) noteNames(b, taken);
      }
      for (const b of s.elseBody ?? []) noteNames(b, taken);
      return;
    case 'for':
      noteNames(s.init, taken);
      see(s.cond);
      noteNames(s.update, taken);
      for (const b of s.body) noteNames(b, taken);
      return;
    case 'switch':
      see(s.scrut);
      for (const c of s.cases) for (const b of c.body) noteNames(b, taken);
      for (const b of s.defaultBody ?? []) noteNames(b, taken);
      return;
    default:
      return;
  }
}
