import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { fresh } from './names.js';
import { runsInArm } from './pending.js';
import type { Fn } from './writes.js';

type Match = Extract<Expr, { op: 'matchExpr' }>;

export const runsInAnArm = (e: Match, fn: Fn): boolean =>
  [...e.cases.map(([, value]) => value), e.default].some((value) => runsInArm(value, fn));

export function chosenInto(e: Match, out: Stmt[], fn: Fn): Expr {
  const name = fresh(fn);
  const target: Expr = { op: 'varref', type: e.type, name };
  const assign = (expr: Expr): Stmt[] => [
    expr.op === 'call' && expr.span !== undefined
      ? { s: 'assign', target, expr, span: expr.span }
      : { s: 'assign', target, expr },
  ];
  out.push({ s: 'var', name, type: e.type });
  fn.runStatement(
    {
      s: 'switch',
      scrut: e.scrutinee,
      cases: e.cases.map(([tag, value]) => ({ values: [tag], body: assign(value) })),
      defaultBody: assign(e.default),
    },
    out,
  );
  return { ...target };
}
