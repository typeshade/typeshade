import type { Expr, ModuleDecl } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { externFnsOf, externVarsOf } from '../ir/host-functions.js';
import type { FnWrites } from './effects.js';

export const HOST_STATE = '<host>';

export function addHostEntries(m: ModuleDecl, table: Map<string, Set<string>>): void {
  for (const h of externFnsOf(m)) {
    if (h.pure === true) continue;
    const entry = table.get(h.name) ?? new Set<string>();
    table.set(h.name, entry.add(HOST_STATE));
    for (const v of externVarsOf(m)) entry.add(v.name);
  }
}

export interface HostCallers {
  readonly all: ReadonlySet<string>;
  readonly marked: ReadonlySet<string>;
}

export const NO_HOST_CALLERS: HostCallers = { all: new Set(), marked: new Set() };

function withCallers(m: ModuleDecl, hosts: readonly string[]): ReadonlySet<string> {
  const out = new Set(hosts);
  if (out.size === 0) return out;
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of m.funcs) {
      if (out.has(f.name)) continue;
      let calls = false;
      for (const s of f.body)
        eachStmtExpr(s, (e) =>
          eachExpr(e, (x) => {
            if (x.op === 'call' && out.has(x.fn)) calls = true;
          }),
        );
      if (!calls) continue;
      out.add(f.name);
      grew = true;
    }
  }
  return out;
}

export function hostCallersOf(m: ModuleDecl): HostCallers {
  const hosts = externFnsOf(m);
  if (hosts.length === 0) return NO_HOST_CALLERS;
  const named = (of: typeof hosts): string[] => of.map((h) => h.name);
  return {
    all: withCallers(m, named(hosts)),
    marked: withCallers(m, named(hosts.filter((h) => h.pure === true))),
  };
}

export const reachesHost = (name: string, writes: FnWrites | undefined): boolean =>
  writes?.hostCallers.all.has(name) === true;

function countCalls(e: Expr, counted: (fn: string) => boolean): number {
  let n = 0;
  eachExpr(e, (x) => {
    if (x.op === 'call' && counted(x.fn)) n++;
  });
  return n;
}

export const writesHostState = (name: string, writes: FnWrites): boolean =>
  writes.get(name)?.outside.has(HOST_STATE) === true;

export const hostCallCount = (e: Expr, writes: FnWrites): number =>
  countCalls(e, (fn) => reachesHost(fn, writes));

export const unmarkedHostCallCount = (e: Expr, writes: FnWrites): number =>
  countCalls(e, (fn) => writesHostState(fn, writes));

export const mayRunEarly = (e: Expr, writes: FnWrites): boolean =>
  countCalls(e, (fn) => writes.hostCallers.marked.has(fn)) === 0;

export const choosesArmLate = (e: Expr, callers: HostCallers): boolean =>
  e.op === 'select' &&
  e.cond.type.kind === 'scalar' &&
  countCalls(e.ifTrue, (fn) => callers.marked.has(fn)) +
    countCalls(e.ifFalse, (fn) => callers.marked.has(fn)) >
    0;
