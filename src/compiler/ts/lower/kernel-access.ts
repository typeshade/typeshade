import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { atomicWriteRoot } from '../../../core/passes/effects.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils/statements.js';

type Call = Expr & { op: 'call' };
type Place = readonly string[];

const ANY = '*';
const COMPONENTS = ['xyzw', 'rgba'];

export interface Accesses {
  readonly reads: Place[];
  readonly writes: Place[];
}

export const noAccesses = (): Accesses => ({ reads: [], writes: [] });

function stepOf(e: Expr & { op: 'member' | 'index' }): string {
  if (e.op === 'index')
    return e.idx.op === 'lit' && typeof e.idx.value === 'number' ? `[${String(e.idx.value)}]` : ANY;
  if (e.base.type.kind !== 'vec') return `.${e.field}`;
  const at = COMPONENTS.map((names) => names.indexOf(e.field)).find((k) => k >= 0);
  return e.field.length === 1 && at !== undefined ? `[${String(at)}]` : ANY;
}

export function placeOf(e: Expr): Place | undefined {
  if (e.op === 'varref' || e.op === 'param') return [e.name];
  if (e.op !== 'member' && e.op !== 'index') return undefined;
  const base = placeOf(e.base);
  return base === undefined ? undefined : [...base, stepOf(e)];
}

export function indicesOf(place: Expr): Expr[] {
  if (place.op === 'index') return [...indicesOf(place.base), place.idx];
  return place.op === 'member' ? indicesOf(place.base) : [];
}

export const meet = (a: readonly Place[], b: readonly Place[]): boolean =>
  a.some((p) =>
    b.some((q) =>
      p.slice(0, q.length).every((step, i) => step === q[i] || step === ANY || q[i] === ANY),
    ),
  );

export const byReference = (call: Call, i: number): Place | undefined =>
  call.declRef?.params[i]?.mode === 'inout' ? placeOf(call.args[i]!) : undefined;

export function bodyAccesses(call: Call, active: ReadonlySet<FuncDecl> = new Set()): Accesses {
  const out = noAccesses();
  const root = atomicWriteRoot(call);
  if (root !== undefined) out.writes.push([root]);
  const fn = call.declRef;
  if (fn === undefined || active.has(fn)) return out;
  const inner = noAccesses();
  const within = new Set([...active, fn]);
  for (const s of fn.body) gatherStmt(s, inner, within);
  const own = new Set(fn.params.map((p) => p.name));
  collectLocals(fn.body, own);
  const outside = (places: readonly Place[]): Place[] =>
    places.flatMap(([name, ...rest]) => {
      const at = byReference(
        call,
        fn.params.findIndex((p) => p.name === name),
      );
      if (at !== undefined) return [[...at, ...rest]];
      return own.has(name!) ? [] : [[name!, ...rest]];
    });
  out.reads.push(...outside(inner.reads));
  out.writes.push(...outside(inner.writes));
  return out;
}

export function callAccesses(call: Call, active?: ReadonlySet<FuncDecl>): Accesses {
  const out = noAccesses();
  call.args.forEach((a, i) => {
    const parts = byReference(call, i) === undefined ? [a] : indicesOf(a);
    for (const e of parts) gather(e, out, active);
  });
  const body = bodyAccesses(call, active);
  out.reads.push(...body.reads);
  out.writes.push(...body.writes);
  return out;
}

function gather(e: Expr, out: Accesses, active?: ReadonlySet<FuncDecl>): void {
  const place = placeOf(e);
  if (place !== undefined) {
    out.reads.push(place);
    for (const k of indicesOf(e)) gather(k, out, active);
  } else if (e.op === 'call') {
    const { reads, writes } = callAccesses(e, active);
    out.reads.push(...reads);
    out.writes.push(...writes);
  } else {
    mapChildren(e, (c) => {
      gather(c, out, active);
      return c;
    });
  }
}

function gatherStmt(s: Stmt, out: Accesses, active: ReadonlySet<FuncDecl>): void {
  if (s.s === 'assign' || s.s === 'assignOp') {
    const place = placeOf(s.target);
    if (place !== undefined) out.writes.push(place);
  }
  eachStmtExpr(
    s,
    (e) => gather(e, out, active),
    (b) => gatherStmt(b, out, active),
  );
}

export function writtenBy(fn: FuncDecl): Set<string> {
  const out = noAccesses();
  for (const s of fn.body) gatherStmt(s, out, new Set([fn]));
  return new Set(out.writes.map(([name]) => name!));
}
