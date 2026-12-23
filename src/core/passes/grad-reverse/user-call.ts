import type { Expr, FuncDecl } from '../../ir/nodes.js';
import { isKnownIntrinsic } from '../../intrinsics.js';

export const isUserCall = (
  funcs: ReadonlyMap<string, FuncDecl>,
  e: Extract<Expr, { op: 'call' }>,
): FuncDecl | undefined =>
  e.declRef === undefined && isKnownIntrinsic(e.fn) ? undefined : funcs.get(e.fn);
