import type { Stmt } from '../../ir/nodes.js';
import { eachStmtExpr } from '../../ir/visit.js';
import type { ShaderType } from '../../ir/types.js';
import type { Via, Exit } from './types.js';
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
