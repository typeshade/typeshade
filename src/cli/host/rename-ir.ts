import { isBuiltinCall } from '../../core/builtin-ids.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/index.js';
import { mapStmtExpr } from '../../core/ir/visit.js';
import { mapExpr } from '../../core/passes/opt/ir-transform.js';

export interface Naming {
  readonly stem: string;
  readonly functions: ReadonlyMap<string, string>;
  readonly values: ReadonlyMap<string, string>;
}

export function stemApartFrom(taken: string): string {
  let stem = 'host';
  while (new RegExp(String.raw`\b${stem}[_01]`).test(taken)) stem = `${stem}x`;
  return stem;
}

function prefixer(stem: string): (name: string) => string {
  const given = new Map<string, string>();
  const used = new Set<string>();
  return (name) => {
    const known = given.get(name);
    if (known !== undefined) return known;
    let next = `${stem}_${name.replace(/^_+/, '').replace(/__+/g, '_')}`;
    while (used.has(next)) next = `${next}x`;
    given.set(name, next);
    used.add(next);
    return next;
  };
}

export function renamedApart(module: ModuleDecl, naming: Naming): ModuleDecl {
  const own = prefixer(naming.stem);
  const declared = new Set(module.funcs.map((f) => f.name));
  const callee = (name: string): string => naming.functions.get(name) ?? own(name);
  const expr = (e: Expr): Expr =>
    mapExpr(e, (x) => {
      if (x.op === 'constref') {
        const value = naming.values.get(x.name);
        return value === undefined
          ? { ...x, name: own(x.name) }
          : { op: 'varref', type: x.type, name: value };
      }
      if (x.op === 'varref' || x.op === 'param') return { ...x, name: own(x.name) };
      if (x.op === 'call' && declared.has(x.fn) && !isBuiltinCall(x))
        return { ...x, fn: callee(x.fn) };
      return x;
    });
  const stmt = (s: Stmt): Stmt => {
    if (s.s === 'let') return { ...s, name: own(s.name), expr: expr(s.expr) };
    if (s.s === 'var')
      return { ...s, name: own(s.name), ...(s.init !== undefined && { init: expr(s.init) }) };
    const mapped = mapStmtExpr(s, expr, stmt);
    return mapped.s === 'for' && mapped.counted !== undefined
      ? { ...mapped, counted: { ...mapped.counted, name: own(mapped.counted.name) } }
      : mapped;
  };
  const func = (f: FuncDecl): FuncDecl => ({
    ...f,
    name: callee(f.name),
    params: f.params.map((p) => ({ ...p, name: own(p.name) })),
    body: f.body.map(stmt),
  });
  return {
    ...module,
    funcs: module.funcs.map(func),
    consts: module.consts.map((c) => ({
      ...c,
      name: own(c.name),
      ...(c.valueExpr !== undefined && { valueExpr: expr(c.valueExpr) }),
    })),
    vars: (module.vars ?? []).map((v) => ({
      ...v,
      name: own(v.name),
      ...(v.init !== undefined && { init: expr(v.init) }),
    })),
  };
}
