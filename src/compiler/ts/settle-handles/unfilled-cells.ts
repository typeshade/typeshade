// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { holdsHandle, structsWithHandles } from '../../../core/passes/caller-memory.js';
import { isFunctionValue } from '../function-values/registry.js';

function rootNameOf(place: Expr): string | undefined {
  if (place.op === 'index' || place.op === 'member') return rootNameOf(place.base);
  return place.op === 'varref' ? place.name : undefined;
}

export function unfilledCells(m: ModuleDecl): ReadonlySet<string> {
  const holders = structsWithHandles(m.structs);
  const cells = (m.vars ?? []).filter((v) => holdsHandle(v.type, holders)).map((v) => v.name);
  const unfilled = new Set(cells);
  const visit = (s: Stmt): void => {
    if (s.s === 'assign' && holdsHandle(s.target.type, holders))
      unfilled.delete(rootNameOf(s.target) ?? '');
    eachStmtExpr(s, () => undefined, visit);
  };
  for (const f of m.funcs) f.body.forEach(visit);
  return unfilled;
}

const isTagOfAFunctionValue = (e: Expr): boolean =>
  e.op === 'member' && e.field === 'tag' && isFunctionValue(e.base.type);

function lastAsDefault<T, D>(
  cases: readonly T[],
  otherwise: D,
  bodyOf: (c: T) => D,
  canRun: (body: D) => boolean,
): { readonly cases: readonly T[]; readonly otherwise: D } {
  const kept = cases.filter((c) => canRun(bodyOf(c)));
  if (canRun(otherwise) || kept.length === 0) return { cases: kept, otherwise };
  return { cases: kept.slice(0, -1), otherwise: bodyOf(kept.at(-1)!) };
}

export function withoutUnmadeFunctions(m: ModuleDecl): ModuleDecl {
  const unfilled = unfilledCells(m);
  if (unfilled.size === 0) return m;
  const valueRuns = (value: Expr): boolean => {
    let runs = true;
    eachExpr(value, (e) => {
      if (e.op === 'varref' && unfilled.has(e.name)) runs = false;
    });
    return runs;
  };
  const bodyRuns = (body: readonly Stmt[]): boolean => {
    let runs = true;
    const visit = (s: Stmt): void => eachStmtExpr(s, (e) => void (runs &&= valueRuns(e)), visit);
    body.forEach(visit);
    return runs;
  };
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    if (inner.op !== 'matchExpr' || !isTagOfAFunctionValue(inner.scrutinee)) return inner;
    const { cases, otherwise } = lastAsDefault(
      inner.cases,
      inner.default,
      ([, value]) => value,
      valueRuns,
    );
    return { ...inner, cases, default: otherwise };
  };
  const stmt = (s: Stmt): Stmt => {
    const inner = mapStmtExpr(s, expr, stmt);
    if (inner.s !== 'switch' || !isTagOfAFunctionValue(inner.scrut)) return inner;
    const { cases, otherwise } = lastAsDefault(
      inner.cases,
      inner.defaultBody ?? [],
      ({ body }) => body,
      bodyRuns,
    );
    return { ...inner, cases, defaultBody: otherwise };
  };
  return { ...m, funcs: m.funcs.map((f): FuncDecl => ({ ...f, body: f.body.map(stmt) })) };
}
