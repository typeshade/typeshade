import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { fresh } from './names.js';
import type { Fn } from './writes.js';
import { sameBranchAs } from './written-branch.js';

export interface ArmPlace {
  readonly ahead: Stmt[];
  readonly place: Expr;
}

function withIndexesHeld({ ahead, place }: ArmPlace, declared: Stmt[], fn: Fn): Expr {
  if (ahead.length === 0) return place;
  const held = (e: Expr, value: number | boolean): Expr => {
    if (e.op === 'lit') return e;
    const { type } = e;
    const name = fresh(fn);
    declared.push({ s: 'var', name, type, init: { op: 'lit', type, value } });
    ahead.push({ s: 'assign', target: { op: 'varref', type, name }, expr: e });
    return { op: 'varref', type, name };
  };
  const hold = (e: Expr): Expr => {
    if (e.op === 'select')
      return { ...e, cond: held(e.cond, false), ifTrue: hold(e.ifTrue), ifFalse: hold(e.ifFalse) };
    if (e.op !== 'index') return mapChildren(e, hold);
    return { ...e, base: hold(e.base), idx: held(e.idx, 0) };
  };
  return hold(place);
}

export function runInItsArm(
  choice: Extract<Expr, { op: 'select' }>,
  arms: readonly [ArmPlace, ArmPlace],
  out: Stmt[],
  fn: Fn,
): [Expr, Expr] {
  const declared: Stmt[] = [];
  const [yes, no] = arms.map((arm) => withIndexesHeld(arm, declared, fn)) as [Expr, Expr];
  const branch = sameBranchAs<Stmt>(choice, {
    s: 'if',
    arms: [{ cond: choice.cond, body: arms[0].ahead }],
    elseBody: arms[1].ahead,
  });
  fn.built.set(branch, 'conditional');
  out.push(...declared, branch);
  return [yes, no];
}
