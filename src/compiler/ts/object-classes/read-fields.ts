import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { placeOf } from './written-while-held.js';

export type FieldsRead = ReadonlySet<string> | undefined;

export function fieldsReadOf(
  f: FuncDecl,
  name: string,
  funcs: ReadonlyMap<string, FuncDecl>,
  open: ReadonlySet<string> = new Set(),
): FieldsRead {
  const key = `${f.name} ${name}`;
  if (open.has(key)) return new Set();
  const inner = new Set([...open, key]);
  const read = new Set<string>();
  let isWhole = false;
  const visitIndices = (e: Expr): void => {
    if (e.op === 'index') visit(e.idx);
    if (e.op === 'member' || e.op === 'index') visitIndices(e.base);
  };
  const visit = (e: Expr): Expr => {
    const place = placeOf(e);
    if (place.root === name) {
      const [field] = place.steps;
      if (field === undefined) isWhole = true;
      else read.add(field);
    }
    if (e.op !== 'call') {
      if (place.root !== name) return mapChildren(e, visit);
      visitIndices(e);
      return e;
    }
    e.args.forEach((a, i) => {
      const callee = funcs.get(e.fn);
      const param = callee?.params[i];
      const isBare = (a.op === 'varref' || a.op === 'param') && a.name === name;
      if (!isBare || callee === undefined || param === undefined || callee.body.length === 0)
        return void visit(a);
      const there = fieldsReadOf(callee, param.name, funcs, inner);
      if (there === undefined) isWhole = true;
      else for (const field of there) read.add(field);
    });
    return e;
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => void visit(e), walk);
  f.body.forEach(walk);
  return isWhole ? undefined : read;
}
