import type { Expr, FuncDecl } from '../ir/nodes.js';
import { eachExpr } from '../ir/visit.js';
import { isCheckCall } from '../check-message.js';
import { EFFECTFUL_INTRINSICS, targetRoot, writeFacts, type WriteFacts } from './effects.js';

type Call = Expr & { op: 'call' };

const hasOwnEffect = (x: Call): boolean =>
  x.host === true ||
  isCheckCall(x) ||
  x.fn.startsWith('console.') ||
  (EFFECTFUL_INTRINSICS.has(x.fn) && x.fn !== 'pushCount');

const isGivenAPlaceOutside = (x: Call, callee: FuncDecl, facts: WriteFacts): boolean =>
  callee.params.some((p, i) => {
    if (p.mode !== 'inout') return false;
    const root = x.args[i] === undefined ? undefined : targetRoot(x.args[i]);
    return !(
      (root?.op === 'varref' || root?.op === 'param') &&
      (facts.owned.has(root.name) || facts.inoutParams.has(root.name))
    );
  });

export function mustRunOnce(e: Expr, funcs: readonly FuncDecl[] = []): boolean {
  const known = new Map<FuncDecl, boolean>();
  const calleeOf = (x: Call): FuncDecl | undefined =>
    x.declRef ?? funcs.find((f) => f.name === x.fn);
  const writesOutside = (f: FuncDecl): boolean => {
    const answer = known.get(f);
    if (answer !== undefined) return answer;
    known.set(f, false);
    const facts = writeFacts(f);
    const writes =
      facts.direct.outside.size > 0 ||
      facts.calls.some((x) => {
        const callee = calleeOf(x);
        if (callee === undefined) return hasOwnEffect(x);
        return writesOutside(callee) || isGivenAPlaceOutside(x, callee, facts);
      });
    known.set(f, writes);
    return writes;
  };
  const hasEffect = (x: Call): boolean => {
    const callee = calleeOf(x);
    if (callee === undefined) return hasOwnEffect(x);
    return callee.params.some((p) => p.mode === 'inout') || writesOutside(callee);
  };
  let found = false;
  eachExpr(e, (x) => {
    found ||= x.op === 'call' && hasEffect(x);
  });
  return found;
}
