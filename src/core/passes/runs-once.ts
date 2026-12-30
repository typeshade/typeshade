import type { Expr, FuncDecl } from '../ir/nodes.js';
import { eachExpr } from '../ir/visit.js';
import { isConsoleCall } from '../ir/console-calls.js';
import { isCheckCall } from '../check-message.js';
import { EFFECTFUL_INTRINSICS, writeFacts } from './effects.js';

type Call = Expr & { op: 'call' };

const hasOwnEffect = (x: Call): boolean =>
  x.host === true ||
  isCheckCall(x) ||
  isConsoleCall(x) ||
  (EFFECTFUL_INTRINSICS.has(x.fn) && x.fn !== 'pushCount');

export function mustRunOnce(e: Expr, funcs: readonly FuncDecl[] = []): boolean {
  const known = new Map<FuncDecl, boolean>();
  const calledHasEffect = (x: Call): boolean => {
    const callee = x.declRef ?? funcs.find((f) => f.name === x.fn);
    return callee === undefined ? hasOwnEffect(x) : changesState(callee);
  };
  const changesState = (f: FuncDecl): boolean => {
    const answer = known.get(f);
    if (answer !== undefined) return answer;
    known.set(f, false);
    const changes = f.params.some((p) => p.mode === 'inout') || bodyChangesState(writeFacts(f));
    known.set(f, changes);
    return changes;
  };
  const bodyChangesState = ({ direct, calls }: ReturnType<typeof writeFacts>): boolean =>
    direct.outside.size + direct.params.size > 0 || calls.some(calledHasEffect);
  let found = false;
  eachExpr(e, (x) => {
    found ||= x.op === 'call' && calledHasEffect(x);
  });
  return found;
}
