import type { Expr, FuncDecl } from '../../ir/nodes.js';
import { isBuiltinCall } from '../../builtin-ids.js';

export const isUserCall = (
  funcs: ReadonlyMap<string, FuncDecl>,
  e: Extract<Expr, { op: 'call' }>,
): FuncDecl | undefined => (isBuiltinCall(e) ? undefined : funcs.get(e.fn));
