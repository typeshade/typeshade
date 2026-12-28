import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { celledIn } from '../function-values/cells/registry.js';

export function partsOf(type: ShaderType, scope: LoweringScope): ReadonlySet<string> {
  const parts = new Set<string>();
  const take = (t: ShaderType): void => {
    if ((t.kind !== 'struct' && t.kind !== 'array') || parts.has(typeKey(t))) return;
    parts.add(typeKey(t));
    if (t.kind === 'array') take(t.elem);
    else for (const f of scope.structByName(t.name)?.fields ?? []) take(f.type);
  };
  take(type);
  return parts;
}

export type Step = string | undefined;

export interface Place {
  readonly root: string | undefined;
  readonly owners: readonly string[];
  readonly steps: readonly Step[];
}

export function placeOf(e: Expr): Place {
  const owners: string[] = [];
  const steps: Step[] = [];
  let at = e;
  while (at.op === 'member' || at.op === 'index') {
    if (at.op === 'member') steps.unshift(at.field);
    else steps.unshift(at.idx.op === 'lit' ? String(at.idx.value) : undefined);
    at = at.base;
    owners.push(typeKey(at.type));
  }
  const root = at.op === 'varref' || at.op === 'param' ? at.name : undefined;
  return { root, owners, steps };
}

export const paramsOf = (
  call: Expr & { readonly op: 'call' },
  funcs: ReadonlyMap<string, FuncDecl>,
): FuncDecl['params'] =>
  (funcs.get(call.fn) ?? (call.declRef as FuncDecl | undefined))?.params ?? [];

export function eachWrite(
  body: readonly Stmt[],
  funcs: ReadonlyMap<string, FuncDecl>,
  onWrite: (place: Place) => void,
): void {
  const visit = (e: Expr): void => {
    if (e.op !== 'call') return;
    const params = paramsOf(e, funcs);
    e.args.forEach((a, i) => {
      if (params[i]?.mode !== 'inout') return;
      const place = placeOf(a);
      onWrite({ ...place, owners: [typeKey(a.type), ...place.owners] });
    });
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') onWrite(placeOf(s.target));
    eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  };
  body.forEach(walk);
}

export function ownStorage(f: FuncDecl): ReadonlySet<string> {
  const own = new Set(f.params.map((p) => p.name));
  const walk = (s: Stmt): void => {
    if (s.s === 'var' || s.s === 'let') own.add(s.name);
    eachStmtExpr(s, () => undefined, walk);
  };
  f.body.forEach(walk);
  for (const celled of celledIn(f.name).keys()) own.delete(celled);
  return own;
}
