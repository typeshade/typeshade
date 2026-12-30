import type { Expr, ExternFnDecl, ExternVarDecl, ModuleDecl, Stmt } from './nodes.js';
import { eachExpr, eachStmtExpr } from './visit.js';

export type ExternDecl = ExternVarDecl | ExternFnDecl;

export const isExternFn = (x: ExternDecl): x is ExternFnDecl => 'kind' in x;

export const externFnsOf = (m: Pick<ModuleDecl, 'externs'>): readonly ExternFnDecl[] =>
  (m.externs ?? []).filter(isExternFn);

export const externVarsOf = (m: ModuleDecl): readonly ExternVarDecl[] =>
  (m.externs ?? []).filter((x): x is ExternVarDecl => !isExternFn(x));

export const isHostCall = (
  e: Expr,
  hostFns: ReadonlySet<string>,
): e is Expr & { readonly op: 'call'; readonly host: true } =>
  e.op === 'call' && e.host === true && hostFns.has(e.fn);

export const hostNames = (m: ModuleDecl): ReadonlySet<string> =>
  new Set(externFnsOf(m).map((f) => f.name));

export function hostSymbolsUsed(m: ModuleDecl, from?: string): readonly string[] {
  const functions = new Set(externFnsOf(m).map((f) => f.name));
  const globals = new Set(externVarsOf(m).map((v) => v.name));
  if (functions.size === 0 && globals.size === 0) return [];
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const used = new Set<string>();
  const seen = new Set<string>();
  const work = from === undefined ? m.funcs.map((f) => f.name) : [from];
  const read = (x: Expr): void => {
    if (x.op === 'externref' && globals.has(x.name)) used.add(x.name);
    if (x.op !== 'call') return;
    if (x.host === true && functions.has(x.fn)) used.add(x.fn);
    else work.push(x.fn);
  };
  const visit = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, read), visit);
  while (work.length > 0) {
    const name = work.pop()!;
    const f = byName.get(name);
    if (f === undefined || seen.has(name)) continue;
    seen.add(name);
    f.body.forEach(visit);
  }
  return [...used].sort();
}
