import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { collectNames, rootOf } from '../grad/tangent-types.js';
import { forChildren } from './expressions.js';
import { isUserCall } from './user-call.js';

export function writesOutside(
  g: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  seen: Set<string>,
): boolean {
  if (seen.has(g.name)) return false;
  seen.add(g.name);
  const own = new Set(g.params.map((p) => p.name));
  collectNames(g.body, own);
  let found = false;
  const expr = (e: Expr): void => {
    if (found) return;
    if (e.op === 'call') {
      const h = isUserCall(funcs, e);
      if (h !== undefined && writesOutside(h, funcs, seen)) found = true;
      else if (
        h === undefined &&
        /^(atomic|texture(Store)|store|workgroupBarrier|storageBarrier)/.test(e.fn)
      )
        found = true;
    }
    forChildren(e, expr);
  };
  const walk = (b: readonly Stmt[]): void => {
    for (const s of b) {
      if (found) return;
      switch (s.s) {
        case 'assign':
        case 'assignOp': {
          const r = rootOf(s.target);
          if (r === undefined || !own.has(r)) found = true;
          expr(s.expr);
          break;
        }
        case 'let':
          expr(s.expr);
          break;
        case 'var':
          if (s.init) expr(s.init);
          break;
        case 'call':
        case 'return':
          if (s.expr) expr(s.expr);
          break;
        case 'if':
          s.arms.forEach((a) => {
            expr(a.cond);
            walk(a.body);
          });
          if (s.elseBody) walk(s.elseBody);
          break;
        case 'switch':
          s.cases.forEach((c) => walk(c.body));
          if (s.defaultBody) walk(s.defaultBody);
          break;
        case 'for':
          walk([s.init, s.update, ...s.body]);
          break;
        default:
          break;
      }
    }
  };
  walk(g.body);
  return found;
}
