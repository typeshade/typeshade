import type { Expr, ModuleDecl } from '../../ir/index.js';
import { externFnsOf } from '../../ir/host-functions.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { addHostEntries } from '../host-calls.js';
import { bodyHasRaw, collectLocals } from '../opt/expr-utils/statements.js';

export type FnReads = ReadonlyMap<string, ReadonlySet<string>>;

const readMemo = new WeakMap<ModuleDecl, FnReads>();

export const knownReads = (m: ModuleDecl): FnReads | undefined => readMemo.get(m);

export function fnReads(m: ModuleDecl): FnReads {
  const hit = readMemo.get(m);
  if (hit !== undefined) return hit;
  const declared = new Set([...m.funcs, ...externFnsOf(m)].map((f) => f.name));
  const opaque = [
    ...m.bindings.map((b) => b.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...(m.externs ?? []).map((v) => v.name),
  ];
  const reads = new Map<string, Set<string>>();
  const callees = new Map<string, Set<string>>();
  for (const f of m.funcs) {
    const owned = new Set<string>(f.params.map((p) => p.name));
    collectLocals(f.body, owned);
    const r = new Set<string>();
    const c = new Set<string>();
    for (const s of f.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && (x.declRef !== undefined || declared.has(x.fn))) c.add(x.fn);
          if (
            (x.op === 'varref' || x.op === 'constref' || x.op === 'externref') &&
            !owned.has(x.name)
          )
            r.add(x.name);
        }),
      );
    if (bodyHasRaw(f.body)) for (const n of opaque) r.add(n);
    reads.set(f.name, r);
    callees.set(f.name, c);
  }
  addHostEntries(m, reads);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs) {
      const r = reads.get(f.name)!;
      const before = r.size;
      for (const callee of callees.get(f.name)!) for (const n of reads.get(callee) ?? []) r.add(n);
      if (r.size !== before) changed = true;
    }
  }
  readMemo.set(m, reads);
  return reads;
}

export function inheritReads(from: ModuleDecl, to: ModuleDecl): void {
  const reads = readMemo.get(from);
  if (reads !== undefined && !readMemo.has(to)) readMemo.set(to, reads);
}

export function callReadsAny(
  x: Expr,
  names: ReadonlySet<string>,
  reads: FnReads | undefined,
): boolean {
  if (x.op !== 'call' || reads === undefined || names.size === 0) return false;
  const r = reads.get(x.fn);
  if (r === undefined) return false;
  for (const n of r) if (names.has(n)) return true;
  return false;
}
