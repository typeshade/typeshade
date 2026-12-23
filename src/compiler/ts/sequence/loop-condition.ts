import type { Expr, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { boolT } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { armCost, COSTLY_ARM } from '../../../core/passes/select-composite.js';
import { hasWrite, NONE, type Fn } from './writes.js';

type For = Extract<Stmt, { s: 'for' }>;

const hasOperator = (e: Expr): boolean => e.type.kind === 'scalar' || e.type.kind === 'vec';

function isCheap(arm: Expr): boolean {
  let plain = armCost(arm, NONE) < COSTLY_ARM;
  eachExpr(arm, (x) => {
    if (x.type.kind === 'f64' || x.type.kind === 'vec64') plain = false;
  });
  return plain;
}

function choosesByStatement(cond: Expr): boolean {
  let found = false;
  eachExpr(cond, (x) => {
    if (x.op === 'matchExpr') found = true;
    else if (x.op === 'select')
      found ||= !hasOperator(x) || !isCheap(x.ifTrue) || !isCheap(x.ifFalse);
  });
  return found;
}

export function holdsChoiceInATest(s: Stmt): boolean {
  if (s.s === 'for' && choosesByStatement(s.cond)) return true;
  let found = false;
  eachStmtExpr(
    s,
    () => {},
    (inner) => {
      found ||= holdsChoiceInATest(inner);
    },
  );
  return found;
}

export function testedInOrder(s: For, fn: Fn): For {
  if (!hasWrite(s.cond, fn) && !choosesByStatement(s.cond)) return s;
  const { counted: _, ...open } = s;
  const leave: Stmt = {
    s: 'if',
    arms: [{ cond: s.cond, body: [] }],
    elseBody: [{ s: 'break' }],
    ...(s.span !== undefined ? { span: s.span } : {}),
  };
  return { ...open, cond: { op: 'lit', type: boolT, value: true }, body: [leave, ...s.body] };
}
