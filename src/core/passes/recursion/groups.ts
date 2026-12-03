import type { Expr, FuncDecl, Stmt } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { isBuiltinId } from '../../builtin-ids.js';

export function callsMember(e: Expr, names: ReadonlySet<string>): boolean {
  return e.op === 'call' && names.has(e.fn) && (e.declRef !== undefined || !isBuiltinId(e.fn));
}

export function calleesIn(body: readonly Stmt[], names: ReadonlySet<string>): string[] {
  const found: string[] = [];
  const scan = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && callsMember(x, names)) found.push(x.fn);
        }),
      scan,
    );
  body.forEach(scan);
  return found;
}

export function recursiveGroups(funcs: readonly FuncDecl[]): FuncDecl[][] {
  const names = new Set(funcs.map((f) => f.name));
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const edges = new Map(funcs.map((f) => [f.name, [...new Set(calleesIn(f.body, names))]]));
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const open: string[] = [];
  const onOpen = new Set<string>();
  const groups: FuncDecl[][] = [];
  const visit = (name: string): void => {
    index.set(name, index.size);
    low.set(name, index.get(name)!);
    open.push(name);
    onOpen.add(name);
    for (const to of edges.get(name) ?? []) {
      if (!index.has(to)) {
        visit(to);
        low.set(name, Math.min(low.get(name)!, low.get(to)!));
      } else if (onOpen.has(to)) low.set(name, Math.min(low.get(name)!, index.get(to)!));
    }
    if (low.get(name) !== index.get(name)) return;
    const members: string[] = [];
    for (let at = open.pop()!; ; at = open.pop()!) {
      onOpen.delete(at);
      members.push(at);
      if (at === name) break;
    }
    const recursive = members.length > 1 || (edges.get(name) ?? []).includes(name);
    if (recursive)
      groups.push(
        funcs.filter((f) => members.includes(f.name)).map((f) => byName.get(f.name) ?? f),
      );
  };
  for (const f of funcs) if (!index.has(f.name)) visit(f.name);
  return groups;
}

export function hasCallTo(e: Expr, names: ReadonlySet<string>): boolean {
  let found = false;
  eachExpr(e, (x) => {
    found ||= callsMember(x, names);
  });
  return found;
}
