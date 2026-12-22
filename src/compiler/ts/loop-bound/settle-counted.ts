// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { eachOperand } from '../../../core/passes/access.js';
import {
  callWrites,
  moduleNamesWrittenBy,
  fnReads,
  fnWrites,
  type FnReads,
  type FnWrites,
} from '../../../core/passes/effects.js';
import { collectMutatedRoots } from '../../../core/passes/opt/expr-utils.js';

type ForStmt = Stmt & { s: 'for' };

export function eachBoundRead(e: Expr, visit: (e: Expr) => void): void {
  visit(e);
  eachOperand(e, (c, access) => {
    if (access !== 'length') eachBoundRead(c, visit);
  });
}

interface BoundNames {
  readonly spelled: ReadonlySet<string>;
  readonly readByFunctions: ReadonlySet<string>;
}

function boundNames(loop: ForStmt, counter: string, reads: FnReads): BoundNames {
  const spelled = new Set<string>();
  const readByFunctions = new Set<string>();
  eachBoundRead(loop.cond, (x) => {
    if ((x.op === 'varref' || x.op === 'param' || x.op === 'externref') && x.name !== counter)
      spelled.add(x.name);
    if (x.op === 'call') for (const name of reads.get(x.fn) ?? []) readByFunctions.add(name);
  });
  return { spelled, readByFunctions };
}

interface WrittenNames {
  readonly byFunctions: ReadonlySet<string>;
  readonly ofTheModule: ReadonlySet<string>;
}

function namesWrittenIn(
  body: readonly Stmt[],
  writes: FnWrites,
  params: ReadonlySet<string>,
): WrittenNames {
  const byFunctions = new Set<string>();
  const byAnything = new Set<string>();
  collectMutatedRoots(body, byAnything, writes);
  const ofTheModule = new Set([...byAnything].filter((name) => !params.has(name)));
  const visit = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op !== 'call' || !writes.has(x.fn)) return;
      for (const name of callWrites(x, writes)) byFunctions.add(name);
      for (const name of moduleNamesWrittenBy(x.fn, writes)) ofTheModule.add(name);
    });
  for (const st of body) eachStmtExpr(st, visit);
  return { byFunctions, ofTheModule };
}

const moduleOf = (funcs: readonly FuncDecl[]): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs,
});

export function openLoopsWhoseBoundACallWrites(funcs: readonly FuncDecl[]): void {
  const m = moduleOf(funcs);
  const writes = fnWrites(m);
  const reads = fnReads(m);
  for (const f of funcs) {
    const params = new Set(f.params.map((p) => p.name));
    const settle = (st: Stmt): void => {
      if (st.s === 'for' && st.counted !== undefined) {
        const everyTrip: Stmt[] = [{ s: 'call', expr: st.cond }, ...st.body];
        const { spelled, readByFunctions } = boundNames(st, st.counted.name, reads);
        const { byFunctions, ofTheModule } = namesWrittenIn(everyTrip, writes, params);
        const written =
          [...spelled].some((name) => byFunctions.has(name)) ||
          [...readByFunctions].some((name) => ofTheModule.has(name));
        if (written) delete (st as { counted?: ForStmt['counted'] }).counted;
      }
      eachStmtExpr(st, () => {}, settle);
    };
    f.body.forEach(settle);
  }
}
