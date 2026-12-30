import { CHECK_FN } from '../../../core/check-message.js';
import { isConsoleCall } from '../../../core/ir/console-calls.js';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { SYNC_INTRINSICS } from '../../../core/passes/effects.js';

type Call = Extract<Expr, { op: 'call' }>;

export const isSeenOutside = (call: Call): boolean =>
  call.host === true ||
  isConsoleCall(call) ||
  (call.declRef === undefined && (call.fn === CHECK_FN || SYNC_INTRINSICS.has(call.fn)));

export function functionsSeenOutside(byName: ReadonlyMap<string, FuncDecl>): ReadonlySet<string> {
  const seen = new Set<string>();
  const callers = new Map<string, Set<string>>();
  for (const f of byName.values())
    for (const s of f.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          if (x.op !== 'call') return;
          if (isSeenOutside(x)) seen.add(f.name);
          if (byName.has(x.fn)) callers.set(x.fn, (callers.get(x.fn) ?? new Set()).add(f.name));
        }),
      );
  for (const name of seen) for (const caller of callers.get(name) ?? []) seen.add(caller);
  return seen;
}
