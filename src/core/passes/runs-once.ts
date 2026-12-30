import type { Expr, FuncDecl } from '../ir/nodes.js';
import { eachExpr } from '../ir/visit.js';
import { isConsoleCall } from '../ir/console-calls.js';
import { isCheckCall } from '../check-message.js';
import { EFFECTFUL_INTRINSICS, targetRoot, writeFacts, type WriteFacts } from './effects.js';
import { mapPlace } from './hoist-in-place/operands.js';

type Call = Expr & { op: 'call' };

const hasOwnEffect = (x: Call, droppable: ReadonlySet<string>): boolean =>
  (x.host === true && !droppable.has(x.fn)) ||
  isCheckCall(x) ||
  isConsoleCall(x) ||
  (EFFECTFUL_INTRINSICS.has(x.fn) && x.fn !== 'pushCount');

const isInout = (f: FuncDecl, name: string): boolean =>
  f.params.some((p) => p.name === name && p.mode === 'inout');

const writesAHandle = (f: FuncDecl, { direct }: WriteFacts): boolean =>
  [...direct.params].some((at) => f.params[at]!.mode !== 'inout');

const isGivenAPlaceOutside = (
  x: Call,
  callee: FuncDecl,
  f: FuncDecl,
  { owned }: WriteFacts,
): boolean =>
  callee.params.some((p, i) => {
    if (p.mode !== 'inout') return false;
    const root = x.args[i] === undefined ? undefined : targetRoot(x.args[i]);
    return !(
      (root?.op === 'varref' || root?.op === 'param') &&
      (owned.has(root.name) || isInout(f, root.name))
    );
  });

export function mustRunOnce(
  e: Expr,
  funcs: readonly FuncDecl[] = [],
  droppable: ReadonlySet<string> = new Set(),
): boolean {
  const known = new Map<FuncDecl, boolean>();
  const calleeOf = (x: Call): FuncDecl | undefined =>
    x.host === true ? undefined : (x.declRef ?? funcs.find((f) => f.name === x.fn));
  const writesOutside = (f: FuncDecl): boolean => {
    const answer = known.get(f);
    if (answer !== undefined) return answer;
    known.set(f, false);
    const facts = writeFacts(f);
    const writes =
      facts.direct.outside.size > 0 ||
      writesAHandle(f, facts) ||
      facts.calls.some((x) => {
        const callee = calleeOf(x);
        if (callee === undefined) return hasOwnEffect(x, droppable);
        return writesOutside(callee) || isGivenAPlaceOutside(x, callee, f, facts);
      });
    known.set(f, writes);
    return writes;
  };
  const hasEffect = (x: Call): boolean => {
    const callee = calleeOf(x);
    if (callee === undefined) return hasOwnEffect(x, droppable);
    return callee.params.some((p) => p.mode === 'inout') || writesOutside(callee);
  };
  let found = false;
  eachExpr(e, (x) => {
    found ||= x.op === 'call' && hasEffect(x);
  });
  return found;
}

export function isInnerIndexRunOnce(place: Expr, outer: Expr, funcs: readonly FuncDecl[]): boolean {
  let found = false;
  mapPlace(place, (idx) => {
    found ||= idx !== outer && mustRunOnce(idx, funcs);
    return idx;
  });
  return found;
}
