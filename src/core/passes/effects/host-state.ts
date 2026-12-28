import type { Expr, ModuleDecl } from '../../ir/index.js';
import { externFnsOf } from '../../ir/host-functions.js';
import { eachExpr } from '../../ir/visit.js';
import { HOST_STATE, fnWrites, type FnWrites } from '../effects.js';

export function hostWrites(m: ModuleDecl): FnWrites | undefined {
  return externFnsOf(m).length === 0 ? undefined : fnWrites(m);
}

export function hostCallCount(e: Expr, writes: FnWrites): number {
  let n = 0;
  eachExpr(e, (x) => {
    if (x.op === 'call' && writes.get(x.fn)?.has(HOST_STATE) === true) n++;
  });
  return n;
}

export const reachesHost = (name: string, writes: FnWrites | undefined): boolean =>
  writes?.get(name)?.has(HOST_STATE) === true;
