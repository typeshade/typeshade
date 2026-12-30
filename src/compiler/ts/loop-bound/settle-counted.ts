// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import { handlesAssignedIn } from '../../../core/passes/handle-variables.js';
import {
  callWrites,
  fnReads,
  fnWrites,
  fnEffectsOf,
  type FnReads,
  type FnWrites,
} from '../../../core/passes/effects.js';
import { eachMemoryRead, isReadThrough } from '../../../core/passes/memory-reads.js';
import { collectMutatedRoots } from '../../../core/passes/opt/expr-utils.js';

type ForStmt = Stmt & { s: 'for' };

interface BoundNames {
  readonly spelled: ReadonlySet<string>;
  readonly memory: ReadonlySet<string>;
  readonly handles: ReadonlySet<string>;
  readonly readByFunctions: ReadonlySet<string>;
}

function boundNames(loop: ForStmt, counter: string, reads: FnReads): BoundNames {
  const spelled = new Set<string>();
  const memory = new Set<string>();
  const handles = new Set<string>();
  const readByFunctions = new Set<string>();
  eachMemoryRead(
    loop.cond,
    (x, readsOf) => {
      if ((x.op === 'varref' || x.op === 'param' || x.op === 'externref') && x.name !== counter) {
        (isMemoryName(x.type) ? handles : spelled).add(x.name);
        if (isMemoryName(x.type) && readsOf === 'its content') memory.add(x.name);
      }
      if (x.op === 'call') for (const name of reads.get(x.fn) ?? []) readByFunctions.add(name);
    },
    isReadThrough,
  );
  return { spelled, memory, handles, readByFunctions };
}

interface WrittenNames {
  readonly byAnything: ReadonlySet<string>;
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
      for (const name of fnEffectsOf(x.fn, writes).outside) ofTheModule.add(name);
    });
  for (const st of body) eachStmtExpr(st, visit);
  return { byAnything, byFunctions, ofTheModule };
}

export function openLoopsWhoseBoundACallWrites(
  funcs: readonly FuncDecl[],
  host: Pick<ModuleDecl, 'externs'>,
): void {
  const m: ModuleDecl = { consts: [], structs: [], bindings: [], funcs, ...host };
  const writes = fnWrites(m);
  const reads = fnReads(m);
  for (const f of funcs) {
    const params = new Set(f.params.map((p) => p.name));
    const settle = (st: Stmt): void => {
      if (st.s === 'for' && st.counted !== undefined) {
        const everyTrip: Stmt[] = [{ s: 'call', expr: st.cond }, ...st.body];
        const { spelled, memory, handles, readByFunctions } = boundNames(
          st,
          st.counted.name,
          reads,
        );
        const { byAnything, byFunctions, ofTheModule } = namesWrittenIn(everyTrip, writes, params);
        const assigned = handlesAssignedIn(everyTrip);
        const written =
          [...handles].some((name) => assigned.has(name)) ||
          [...spelled].some((name) => byFunctions.has(name)) ||
          [...memory].some((name) => byAnything.has(name)) ||
          [...readByFunctions].some((name) => ofTheModule.has(name));
        if (written) delete (st as { counted?: ForStmt['counted'] }).counted;
      }
      eachStmtExpr(st, () => {}, settle);
    };
    f.body.forEach(settle);
  }
}
