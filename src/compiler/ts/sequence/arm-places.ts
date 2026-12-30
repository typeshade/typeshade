import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { fresh } from './names.js';
import type { Fn } from './writes.js';

export interface ArmPlace {
  readonly ahead: Stmt[];
  readonly place: Expr;
}

function withIndexesHeld({ ahead, place }: ArmPlace, declared: Stmt[], fn: Fn): Expr {
  if (ahead.length === 0) return place;
  const hold = (e: Expr): Expr => {
    if (e.op !== 'index') return mapChildren(e, hold);
    const base = hold(e.base);
    if (e.idx.op === 'lit') return { ...e, base };
    const { type } = e.idx;
    const name = fresh(fn);
    declared.push({ s: 'var', name, type, init: { op: 'lit', type, value: 0 } });
    ahead.push({ s: 'assign', target: { op: 'varref', type, name }, expr: e.idx });
    return { ...e, base, idx: { op: 'varref', type, name } };
  };
  return hold(place);
}

export function runInItsArm(
  cond: Expr,
  arms: readonly [ArmPlace, ArmPlace],
  out: Stmt[],
  fn: Fn,
): [Expr, Expr] {
  const declared: Stmt[] = [];
  const [yes, no] = arms.map((arm) => withIndexesHeld(arm, declared, fn)) as [Expr, Expr];
  const branch: Stmt = { s: 'if', arms: [{ cond, body: arms[0].ahead }], elseBody: arms[1].ahead };
  fn.built.set(branch, 'conditional');
  out.push(...declared, branch);
  return [yes, no];
}
