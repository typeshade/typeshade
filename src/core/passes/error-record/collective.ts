import type { FuncDecl, ModuleDecl } from '../../ir/index.js';
import { DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../../intrinsics.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { reachFrom } from '../stage-bindings.js';
import { isWorkgroupUniformCall } from '../uniformity/workgroup-uniform-call.js';

export function holdsCollective(m: ModuleDecl, entry: FuncDecl): boolean {
  const { fns } = reachFrom(m, [entry]);
  let found = false;
  const scan = (s: FuncDecl['body'][number]): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op !== 'call') return;
          found ||=
            DERIVATIVE_INTRINSICS.has(x.fn) ||
            SUBGROUP_INTRINSICS.has(x.fn) ||
            isWorkgroupUniformCall(x.fn);
        }),
      scan,
    );
  for (const f of m.funcs) if (f.name === entry.name || fns.has(f.name)) f.body.forEach(scan);
  return found;
}
