import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { CHECK_FN } from '../../../core/check-message.js';
import { isChosenHandle } from './canonical-handles/mark.js';
import { isMemoryName, namesCallerMemory } from '../../../core/passes/caller-memory.js';
import { HOST_STATE, storedTarget, SYNC_INTRINSICS } from '../../../core/passes/effects.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils/statements.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';

type Call = Expr & { op: 'call' };
export type Place = readonly string[];

const ANY = '*';
const OF_MODULE = 'module ';
const HOST: Place = [OF_MODULE + HOST_STATE];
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
  const isPart = e.op === 'member' || e.op === 'index';
  if (isMemoryName(e.type) && (isPart || isChosenHandle(e))) return [ANY];
  if (e.op === 'varref' || e.op === 'param') return [e.name];
  if (e.op !== 'member' && e.op !== 'index') return undefined;
  const base = placeOf(e.base);
  return base === undefined ? undefined : [...base, stepOf(e)];
}

export function indicesOf(place: Expr): Expr[] {
  if (place.op === 'index') return [...indicesOf(place.base), place.idx];
  return place.op === 'member' ? indicesOf(place.base) : [];
}

const sameStep = (p: string, q: string): boolean => p === q || p === ANY || q === ANY;
const sameRoot = (p: string, q: string): boolean =>
  p === q || p === ANY || q === ANY || p === OF_MODULE + q || q === OF_MODULE + p;

export const meet = (a: readonly Place[], b: readonly Place[]): boolean =>
  a.some((p) =>
    b.some(
      (q) =>
        sameRoot(p[0]!, q[0]!) &&
        p.slice(1, q.length).every((step, i) => sameStep(step, q[i + 1]!)),
    ),
  );

export const mayHold = (outer: Place, inner: Place): boolean =>
  outer.length <= inner.length && meet([outer], [inner]);

function byReference(call: Call, i: number): Place | undefined {
  const param = call.declRef?.params[i];
  if (param === undefined || !namesCallerMemory(param)) return undefined;
  const given = call.args[i]!;
  return given.op === 'call' && isMemoryName(given.type) ? [ANY] : placeOf(given);
}

export function readPartsAt(call: Call, i: number): Expr[] {
  const a = call.args[i]!;
  const elementsStay = call.declRef === undefined && call.fn === 'arrayLength';
  const place = elementsStay ? placeOf(a) : byReference(call, i);
  return place === undefined || a.op === 'call' ? [a] : indicesOf(a);
}

function distinct(places: readonly Place[]): Place[] {
  return [...new Map(places.map((p) => [p.join(' '), p])).values()];
}

const isSeenOutside = (call: Call): boolean =>
  call.host === true ||
  (call.declRef === undefined &&
    (call.fn === CHECK_FN || SYNC_INTRINSICS.has(call.fn) || call.fn.startsWith('console.')));

const sizeOf = ({ reads, writes }: Accesses): number => reads.length + writes.length;

export class KernelAccess {
  private readonly summaries = new Map<FuncDecl, Accesses>();
  private readonly unsettled = new Set<FuncDecl>();
  private readsUnsettled = false;

  of(call: Call): Accesses {
    const out = this.ofBody(call);
    call.args.forEach((_, i) => readPartsAt(call, i).forEach((e) => this.gather(e, out)));
    return out;
  }

  ofBody(call: Call): Accesses {
    const out = noAccesses();
    const target = storedTarget(call);
    const root = target && placeOf(target)?.slice(0, 1);
    if (target !== undefined) out.writes.push(root ?? [ANY]);
    if (isSeenOutside(call)) out.writes.push(HOST);
    const fn = call.declRef;
    if (fn === undefined) return out;
    const params = new Map(fn.params.map((p, i) => [p.name, i]));
    const here = (places: readonly Place[]): Place[] =>
      places.flatMap(([name, ...rest]) => {
        const i = params.get(name!);
        if (i === undefined) return [[name!, ...rest]];
        const at = byReference(call, i);
        return at === undefined ? [] : [[...at, ...rest]];
      });
    const { reads, writes } = this.summary(fn);
    out.reads.push(...here(reads));
    out.writes.push(...here(writes));
    return out;
  }

  ofStatement(s: Stmt): Accesses {
    const out = noAccesses();
    this.gatherStmt(s, out);
    return out;
  }

  writtenBy(fn: FuncDecl): Set<string> {
    return new Set(this.summary(fn).writes.map(([name]) => name!));
  }

  private summary(fn: FuncDecl): Accesses {
    const known = this.summaries.get(fn);
    if (known !== undefined) {
      this.readsUnsettled ||= this.unsettled.has(fn);
      return known;
    }
    const outermost = this.unsettled.size === 0;
    this.unsettled.add(fn);
    this.summaries.set(fn, noAccesses());
    this.summaries.set(fn, this.summarize(fn));
    if (outermost) this.settle();
    return this.summaries.get(fn)!;
  }

  private settle(): void {
    for (let grew = this.readsUnsettled; grew;) {
      grew = false;
      for (const fn of this.unsettled) {
        const next = this.summarize(fn);
        grew ||= sizeOf(next) > sizeOf(this.summaries.get(fn)!);
        this.summaries.set(fn, next);
      }
    }
    this.unsettled.clear();
    this.readsUnsettled = false;
  }

  private summarize(fn: FuncDecl): Accesses {
    const all = noAccesses();
    for (const s of fn.body) this.gatherStmt(s, all);
    const locals = new Set<string>();
    collectLocals(fn.body, locals);
    const params = new Set(fn.params.map((p) => p.name));
    const outside = (places: readonly Place[]): Place[] =>
      distinct(
        places.flatMap((place) => {
          const [name, ...rest] = place;
          if (params.has(name!) || name === ANY || name!.startsWith(OF_MODULE)) return [place];
          if (locals.has(name!)) return [];
          return KERNEL_LOOPS.has(fn) ? [place] : [[OF_MODULE + name!, ...rest]];
        }),
      );
    return { reads: outside(all.reads), writes: outside(all.writes) };
  }

  private gather(e: Expr, out: Accesses): void {
    const place = placeOf(e);
    if (place !== undefined) {
      out.reads.push(place);
      for (const k of indicesOf(e)) this.gather(k, out);
    } else if (e.op === 'call') {
      const { reads, writes } = this.of(e);
      out.reads.push(...reads);
      out.writes.push(...writes);
    } else {
      mapChildren(e, (c) => {
        this.gather(c, out);
        return c;
      });
    }
  }

  private gatherStmt(s: Stmt, out: Accesses): void {
    if (s.s === 'assign' || s.s === 'assignOp') {
      const place = placeOf(s.target);
      if (place !== undefined) out.writes.push(place);
    }
    if (s.s === 'discard') out.writes.push(HOST);
    eachStmtExpr(
      s,
      (e) => this.gather(e, out),
      (b) => this.gatherStmt(b, out),
    );
  }
}
