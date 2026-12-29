import { isSwizzle, fieldLanes } from '../../../core/ir/lanes.js';
import { shownName } from '../../../core/ir/marked-names.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { isChosenHandle } from './canonical-handles/mark.js';
import { isMemoryName, namesCallerMemory } from '../../../core/passes/caller-memory.js';
import { isHandleVariable } from '../../../core/passes/handle-variables.js';
import { mayBeOne, memoryOf, type MemoryName } from '../../../core/passes/effects/shared-memory.js';
import { HOST_STATE, storedTarget } from '../../../core/passes/effects.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils/statements.js';
import { isSeenOutside } from '../sequence/seen-outside.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';

type Call = Expr & { op: 'call' };

export interface Place {
  readonly root: string;
  readonly steps: readonly string[];
  readonly shared?: MemoryName | undefined;
}

const ANY = '*';
const OF_MODULE = 'module ';
const VARIABLE = 'variable ';
const ANYWHERE: Place = { root: ANY, steps: [] };
const HOST: Place = { root: OF_MODULE + HOST_STATE, steps: [] };

export function effectOf(writes: readonly Place[]): string | undefined {
  const root = writes[0]?.root;
  if (root === undefined) return undefined;
  if (root === HOST.root)
    return 'logs, calls the host, orders memory, discards or has a cast that can fail';
  if (root === ANY) return 'writes memory that only the run knows';
  return `writes "${shownName(root.replace(OF_MODULE, '').replace(VARIABLE, ''))}"`;
}

export interface Accesses {
  readonly reads: Place[];
  readonly writes: Place[];
}

export const noAccesses = (): Accesses => ({ reads: [], writes: [] });

function stepOf(e: Part): string {
  if (e.op === 'index')
    return e.idx.op === 'lit' && typeof e.idx.value === 'number' ? `[${String(e.idx.value)}]` : ANY;
  if (isSwizzle(e)) {
    const [lane, ...others] = fieldLanes(e.field);
    return others.length === 0 ? `[${String(lane)}]` : ANY;
  }
  return `.${e.field}`;
}

function sharedNameOf(e: Expr & { op: 'varref' | 'param' }): MemoryName | undefined {
  const memory = memoryOf(e.type);
  return memory === undefined ? undefined : { name: e.name, memory, isBinding: e.op === 'varref' };
}

export const isName = (e: Expr): e is Expr & { op: 'varref' | 'param' } =>
  e.op === 'varref' || e.op === 'param';

type Part = Expr & { op: 'member' | 'index' };

const isPart = (e: Expr): e is Part => e.op === 'member' || e.op === 'index';

function variableAt(e: Expr): Place | undefined {
  if (isName(e)) return { root: (isMemoryName(e.type) ? VARIABLE : '') + e.name, steps: [] };
  const base = isPart(e) ? variableAt(e.base) : undefined;
  return base && { ...base, steps: [...base.steps, stepOf(e as Part)] };
}

export function placeOf(e: Expr): Place | undefined {
  if (!isMemoryName(e.type)) return variableAt(e);
  if (isPart(e) || isChosenHandle(e)) return ANYWHERE;
  return isName(e) ? { root: e.name, steps: [], shared: sharedNameOf(e) } : undefined;
}

export function readsAt(e: Expr): Place[] {
  const places = isMemoryName(e.type) ? [placeOf(e), variableAt(e)] : [placeOf(e)];
  return places.filter((place) => place !== undefined);
}

export function runInPlace(place: Expr): Expr[] {
  if (place.op === 'index') return [...runInPlace(place.base), place.idx];
  if (place.op === 'member') return runInPlace(place.base);
  return isName(place) ? [] : [place];
}

const sameStep = (p: string, q: string): boolean => p === q || p === ANY || q === ANY;
const isSameName = (p: string, q: string): boolean =>
  p === q ||
  p === OF_MODULE + q ||
  q === OF_MODULE + p ||
  (p === ANY && !q.startsWith(VARIABLE)) ||
  (q === ANY && !p.startsWith(VARIABLE));
const sameRoot = (p: Place, q: Place): boolean =>
  isSameName(p.root, q.root) ||
  (p.shared !== undefined && q.shared !== undefined && mayBeOne(p.shared, q.shared));

export const meet = (a: readonly Place[], b: readonly Place[]): boolean =>
  a.some((p) =>
    b.some(
      (q) =>
        sameRoot(p, q) &&
        p.steps.slice(0, q.steps.length).every((step, i) => sameStep(step, q.steps[i]!)),
    ),
  );

export const mayHold = (outer: Place, inner: Place): boolean =>
  outer.steps.length <= inner.steps.length && meet([outer], [inner]);

function byReference(call: Call, i: number): Place | undefined {
  const param = call.declRef?.params[i];
  if (param === undefined || !namesCallerMemory(param)) return undefined;
  const given = call.args[i]!;
  return given.op === 'call' && isMemoryName(given.type) ? ANYWHERE : placeOf(given);
}

export function readPartsAt(call: Call, i: number): Expr[] {
  const a = call.args[i]!;
  const elementsStay = call.declRef === undefined && call.fn === 'arrayLength';
  const place = elementsStay ? placeOf(a) : byReference(call, i);
  return place === undefined ? [a] : runInPlace(a);
}

export function readToPass(call: Call, i: number): Place[] {
  const given = call.args[i]!;
  if (!isMemoryName(given.type) || call.declRef?.params[i]?.mode === 'inout') return [];
  const variable = variableAt(given);
  return variable === undefined ? [] : [variable];
}

function distinct(places: readonly Place[]): Place[] {
  return [...new Map(places.map((p) => [[p.root, ...p.steps].join(' '), p])).values()];
}

const sizeOf = ({ reads, writes }: Accesses): number => reads.length + writes.length;

export class KernelAccess {
  private readonly summaries = new Map<FuncDecl, Accesses>();
  private readonly unsettled = new Set<FuncDecl>();
  private readsUnsettled = false;

  of(call: Call): Accesses {
    const out = this.ofBody(call);
    call.args.forEach((_, i) => {
      readPartsAt(call, i).forEach((e) => this.gather(e, out));
      out.reads.push(...readToPass(call, i));
    });
    return out;
  }

  ofBody(call: Call): Accesses {
    const out = noAccesses();
    const target = storedTarget(call);
    const place = target && placeOf(target);
    if (target !== undefined) out.writes.push(place ? { ...place, steps: [] } : ANYWHERE);
    if (isSeenOutside(call)) out.writes.push(HOST);
    const fn = call.declRef;
    if (fn === undefined) return out;
    const params = new Map(fn.params.map((p, i) => [p.name, i]));
    const here = (places: readonly Place[]): Place[] =>
      places.flatMap((place) => {
        const name = place.root.replace(VARIABLE, '');
        const i = params.get(name);
        if (i === undefined) return [place];
        if (name !== place.root) return variableAt(call.args[i]!) ?? [];
        const at = byReference(call, i);
        return at === undefined ? [] : [{ ...at, steps: [...at.steps, ...place.steps] }];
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
    return new Set(this.summary(fn).writes.map((place) => place.root));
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
    const variables = new Set(fn.params.filter(isHandleVariable).map((p) => VARIABLE + p.name));
    const outside = (places: readonly Place[]): Place[] =>
      distinct(
        places.flatMap((place) => {
          const { root, shared } = place;
          if (root.startsWith(VARIABLE)) return variables.has(root) ? [place] : [];
          if (params.has(root) || root === ANY || root.startsWith(OF_MODULE)) return [place];
          if (locals.has(root)) return shared === undefined ? [] : [ANYWHERE];
          return KERNEL_LOOPS.has(fn) ? [place] : [{ ...place, root: OF_MODULE + root }];
        }),
      );
    return { reads: outside(all.reads), writes: outside(all.writes) };
  }

  private gather(e: Expr, out: Accesses): void {
    if (placeOf(e) !== undefined) {
      out.reads.push(...readsAt(e));
      for (const x of runInPlace(e)) this.gather(x, out);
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
      const place = variableAt(s.target);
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
