import type { Expr, Stmt } from '../../ir/nodes.js';
import { eachStmtExpr } from '../../ir/visit.js';
import type { ShaderType } from '../../ir/types.js';
import type { Env, Exit, Flow, Known, Via } from './types.js';
import { degrade, mergeEnv } from './lattice.js';

export function joinExit(a: Exit | undefined, b: Exit | undefined): Exit | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  const at = a.at === undefined ? b.at : degrade(a.at, b.at);
  return { env: mergeEnv(a.env, b.env), ...(at === undefined ? {} : { at }) };
}

export const afterLoop = (via: Via | undefined): Via =>
  via === 'loop' || via === 'bound-return' ? 'bound-return' : 'loop-return';

export function writesIn(stmts: readonly Stmt[]): number {
  let n = 0;
  const count = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var' || s.s === 'assign' || s.s === 'assignOp' || s.s === 'call')
      n++;
    eachStmtExpr(s, () => undefined, count);
  };
  for (const s of stmts) count(s);
  return n;
}

export function pickedBySelect(t: ShaderType): boolean {
  return t.kind === 'scalar' || t.kind === 'vec' || t.kind === 'f64';
}

// Why: the object that a lifted closure writes is a `param` of it, where a function writes its own
// parameter as a `varref`.
export const isCaptured = (target: Expr): boolean =>
  target.op === 'member' || target.op === 'index' ? isCaptured(target.base) : target.op === 'param';

export function bind(flow: Flow, name: string, value: Known | undefined): Env {
  const next = new Map(flow.env);
  if (value === undefined) next.delete(name);
  else next.set(name, value);
  return next;
}
