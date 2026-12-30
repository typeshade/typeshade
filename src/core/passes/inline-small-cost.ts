import type { FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachBlockStmt as eachBodyStmt, eachBodyExpr } from './opt/sroa/blocks.js';
import { fnEffectsOf, fnWrites, inheritEffects } from './effects.js';
import { functionLogs } from './effects/logs.js';
import { readsAnew } from './effects/read-anew.js';
import { knownReads } from './effects/reads.js';
import { fixpoint } from './opt/optimize.js';
import { varToLet } from './opt/var-to-let.js';
import { constProp } from './opt/const-prop.js';
import { copyProp } from './opt/copy-prop.js';
import { deadBranch } from './opt/dead-branch.js';
import { structCtor } from './opt/struct-ctor.js';
import { memberFold } from './opt/member-fold.js';
import { dce, prepareDce } from './opt/dce.js';

const SETTLE = [varToLet, constProp, copyProp, deadBranch, structCtor, memberFold, dce];

export function bodyCost(body: readonly Stmt[]): number {
  let n = 0;
  eachBodyStmt(body, () => n++);
  eachBodyExpr(body, () => n++);
  return n;
}

const viewOf = (f: FuncDecl, m: ModuleDecl): ModuleDecl => {
  const view: ModuleDecl = { ...m, funcs: [f] };
  inheritEffects(m, view);
  return view;
};

export const settledFn = (f: FuncDecl, m: ModuleDecl): FuncDecl =>
  fixpoint(viewOf(f, m), SETTLE).funcs[0]!;

export const seedDiscardable = (f: FuncDecl, m: ModuleDecl): ReadonlySet<string> =>
  prepareDce(viewOf(f, m));

export function whatSettlingSees(
  called: Iterable<string>,
  m: ModuleDecl,
  discardable: ReadonlySet<string>,
): string {
  const writes = fnWrites(m);
  const reads = knownReads(m);
  return JSON.stringify(
    [...called].map((name) => [
      name,
      writes.has(name),
      [...fnEffectsOf(name, writes).outside],
      [...fnEffectsOf(name, writes).params],
      readsAnew(name, writes),
      functionLogs(name, writes),
      writes.hostCallers.marked.has(name),
      discardable.has(name),
      [...(reads?.get(name) ?? [])],
    ]),
  );
}
