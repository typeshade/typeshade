import type { Expr, Stmt } from '../../ir/nodes.js';
import { bin } from '../grad/expr-constructors.js';
import { eachExpr } from '../../ir/visit.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import { BOOL, I32, ilit, readNames } from './expressions.js';
import { writtenRoots, type Node } from './nodes.js';

function callsAFunction(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && (x.declRef !== undefined || !isKnownIntrinsic(x.fn))) found = true;
  });
  return found;
}

export function headerTrips(
  s: Extract<Stmt, { s: 'for' }>,
  cond: Expr,
  iteration: readonly Node[],
  state: readonly string[],
): Expr | undefined {
  const c = s.counted;
  if (c === undefined || c.op !== 'add' || !(c.step > 0) || !Number.isInteger(c.step))
    return undefined;
  if (cond.op !== 'compare' || (cond.cop !== '<' && cond.cop !== '<=')) return undefined;
  const i = cond.a;
  if (i.op !== 'varref' || i.type.kind !== 'scalar' || i.type.scalar !== 'i32') return undefined;
  const inBody = new Set<string>();
  writtenRoots(
    iteration.filter((_n, k) => k < iteration.length - 1),
    inBody,
  );
  if (inBody.has(i.name)) return undefined;
  const reads = new Set<string>();
  readNames(cond.b, reads);
  if (state.some((st) => st !== i.name && reads.has(st)) || reads.has(i.name)) return undefined;
  if (callsAFunction(cond.b)) return undefined;
  const step = ilit(c.step);
  const span = bin('-', cond.b, i, I32);
  const n =
    cond.cop === '<'
      ? bin('/', bin('+', span, ilit(c.step - 1), I32), step, I32)
      : bin('+', bin('/', span, step, I32), ilit(1), I32);
  return {
    op: 'select',
    type: I32,
    cond: { op: 'compare', type: BOOL, cop: cond.cop, a: i, b: cond.b },
    ifTrue: n,
    ifFalse: ilit(0),
  };
}
