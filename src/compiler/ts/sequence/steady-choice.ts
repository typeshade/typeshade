import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { isCopy } from '../copied-value.js';
import { ANYTHING, isPlace, type Fn } from './writes.js';

type Asked = ReadonlySet<FuncDecl>;

export function choosesTheSame(e: Expr, written: ReadonlySet<string>, fn: Fn): boolean {
  if (written.has(ANYTHING)) return false;
  const isApart = (x: Expr): boolean => {
    let found = false;
    eachExpr(x, (y) => {
      if (y.op === 'call' || ('name' in y && written.has(y.name as string))) found = true;
    });
    return !found;
  };
  const isSteady = (x: Expr, asked: Asked): boolean => {
    if (isCopy(x)) return false;
    if (x.op === 'member') return isSteady(x.base, asked);
    if (x.op === 'index') return isApart(x.idx) && isSteady(x.base, asked);
    if (isPlace(x) || x.op === 'constref') return true;
    if (x.op === 'select')
      return isApart(x.cond) && isSteady(x.ifTrue, asked) && isSteady(x.ifFalse, asked);
    if (x.op !== 'call') return isApart(x);
    const callee = fn.byName.get(x.fn);
    if (callee === undefined || asked.has(callee)) return false;
    const inside = new Set([...asked, callee]);
    return x.args.every((a) => isSteady(a, asked)) && callee.body.every((s) => runs(s, inside));
  };
  const runs = (s: Stmt, asked: Asked): boolean => {
    if (s.s === 'return') return s.expr === undefined || isSteady(s.expr, asked);
    if (s.s === 'let') return isApart(s.expr);
    if (s.s !== 'if') return false;
    const bodies = [...s.arms.map((a) => a.body), s.elseBody ?? []];
    return s.arms.every((a) => isApart(a.cond)) && bodies.flat().every((b) => runs(b, asked));
  };
  return isSteady(e, new Set());
}
