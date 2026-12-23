import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';

type Call = Expr & { op: 'call' };

export const passesCollection = (x: Expr, name: string): boolean =>
  x.op === 'call' &&
  x.declRef !== undefined &&
  x.args.some((a) => a.op === 'param' && a.type.kind === 'collection' && a.name === name);

export interface CollectionClosures {
  readonly copies: readonly FuncDecl[];
  readonly call: (x: Call, nameOf?: ReadonlyMap<string, string>) => Expr;
}

export function collectionClosures(
  m: ModuleDecl,
  read: (x: Call, collection: string) => Expr | undefined,
  fresh: (base: string) => string,
): CollectionClosures {
  const byName = new Map(m.funcs.map((g) => [g.name, g]));
  const made = new Map<string, FuncDecl>();
  const isCollection = (g: FuncDecl, i: number): boolean => g.params[i]?.type.kind === 'collection';

  const copyOf = (g: FuncDecl, held: ReadonlyMap<string, string>): FuncDecl => {
    const key = [g.name, ...held.values()].join();
    const had = made.get(key);
    if (had !== undefined) return had;
    const body: Stmt[] = [];
    const copy: FuncDecl = {
      ...g,
      name: fresh(`${g.name}_${[...held.values()].join('_')}`),
      params: g.params.filter((_, i) => !isCollection(g, i)),
      body,
    };
    made.set(key, copy);
    const rewrite = (e: Expr): Expr => {
      const x = mapChildren(e, rewrite);
      if (x.op !== 'call') return x;
      const target = x.args[0];
      const collection =
        x.declRef === undefined && target?.op === 'param' ? held.get(target.name) : undefined;
      return (collection === undefined ? undefined : read(x, collection)) ?? call(x, held);
    };
    const stmt = (st: Stmt): Stmt => mapStmtExpr(st, rewrite, stmt);
    body.push(...g.body.map(stmt));
    return copy;
  };

  const call = (x: Call, nameOf?: ReadonlyMap<string, string>): Expr => {
    const g = x.declRef === undefined ? undefined : byName.get(x.fn);
    if (g === undefined || !g.params.some((_, i) => isCollection(g, i))) return x;
    const held = new Map<string, string>();
    g.params.forEach((p, i) => {
      const a = x.args[i];
      if (isCollection(g, i) && a?.op === 'param') held.set(p.name, nameOf?.get(a.name) ?? a.name);
    });
    const copy = copyOf(g, held);
    const args = x.args.filter((_, i) => !isCollection(g, i));
    return { ...x, fn: copy.name, args, declRef: copy };
  };

  return {
    get copies() {
      return [...made.values()];
    },
    call,
  };
}
