import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils.js';
import { atomicWriteRoot } from '../../../core/passes/effects.js';
import { isReadAtCall, movedTempOf, runsFirst, runWithNext } from './moved.js';

type Call = Extract<Expr, { op: 'call' }>;
type Step = string;

interface Place {
  readonly root: string;
  readonly path: readonly Step[];
}

interface Summary {
  readonly writes: ReadonlyMap<string, Place>;
  readonly replaces: ReadonlyMap<string, Place>;
}

export type ObjectFate =
  'kept' | 'changed' | 'replaced' | 'surely replaced' | 'changed and replaced';

const ANY = '[*]';
const MODULE = '%';
const EMPTY: Summary = { writes: new Map(), replaces: new Map() };

const isUnknown = (s: Step): boolean => s.startsWith('[*');

function stepOfIndex(idx: Expr, steady: ReadonlySet<string>): Step {
  if (idx.op === 'lit') return `[${String(idx.value)}]`;
  return (idx.op === 'varref' || idx.op === 'param') && steady.has(idx.name)
    ? `[*${idx.name}]`
    : ANY;
}

function placeOf(e: Expr, steady: ReadonlySet<string> = new Set()): Place | undefined {
  const path: Step[] = [];
  let at = e;
  for (;;) {
    if (at.op === 'varref' || at.op === 'param') return { root: at.name, path: path.reverse() };
    if (at.op === 'member') path.push(`.${at.field}`);
    else if (at.op === 'index') path.push(stepOfIndex(at.idx, steady));
    else return undefined;
    at = at.base;
  }
}

function hiddenPlaceOf(e: Expr): Place | undefined {
  const place = placeOf(e);
  return place && { root: MODULE + place.root, path: place.path };
}

const keyOf = (p: Place): string => p.root + p.path.join('');

const mayMeet = (a: readonly Step[], b: readonly Step[]): boolean =>
  a.slice(0, b.length).every((s, i) => s === b[i] || isUnknown(s) || isUnknown(b[i]!));

const surelyWithin = (inner: Place, outer: Place): boolean =>
  inner.root === outer.root &&
  inner.path.length > outer.path.length &&
  outer.path.every((s, i) => s !== ANY && s === inner.path[i]);

const surelyLost = (place: Place, replaced: Replaced): boolean =>
  !place.path.includes(ANY) &&
  [...replaced.values()].some((r) => keyOf(r) === keyOf(place) || surelyWithin(place, r));

const seenFromOutside = (p: Place, params: ReadonlySet<Step>): Place => ({
  root: p.root,
  path: p.path.map((s) => (isUnknown(s) && !params.has(s) ? ANY : s)),
});

function eachStmtIn(body: readonly Stmt[], visit: (s: Stmt) => void): void {
  for (const s of body) {
    visit(s);
    eachStmtExpr(
      s,
      () => {},
      (b) => eachStmtIn([b], visit),
    );
  }
}

function leaves(body: readonly Stmt[], by: readonly Stmt['s'][]): boolean {
  let found = false;
  eachStmtIn(body, (s) => {
    if (by.includes(s.s)) found = true;
  });
  return found;
}

function withoutLastBreak(body: readonly Stmt[]): readonly Stmt[] {
  return body.at(-1)?.s === 'break' ? body.slice(0, -1) : body;
}

const LEAVES: ReadonlySet<Stmt['s']> = new Set(['return', 'discard', 'break', 'continue']);

type For = Extract<Stmt, { s: 'for' }>;

const COMPARES: Readonly<Record<string, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
};

function runsWhole(s: For): boolean {
  const start = s.init.s === 'var' ? s.init.init : undefined;
  if (s.init.s !== 'var' || start?.op !== 'lit' || s.cond.op !== 'compare') return false;
  const { a, b, cop } = s.cond;
  if (a.op !== 'varref' || a.name !== s.init.name || b.op !== 'lit') return false;
  if (COMPARES[cop]?.(Number(start.value), Number(b.value)) !== true) return false;
  return !leaves(s.body, ['break', 'continue', 'return', 'discard']);
}

class Scope {
  readonly own: ReadonlySet<string>;
  readonly steady: ReadonlySet<string>;

  constructor(f: FuncDecl, byName: ReadonlyMap<string, FuncDecl>) {
    const own = new Set(f.params.map((p) => p.name));
    collectLocals(f.body, own);
    this.own = own;
    const steady = new Set(own);
    const seeCalls = (e: Expr): void =>
      eachExpr(e, (x) => {
        if (x.op !== 'call') return;
        byName.get(x.fn)?.params.forEach((p, i) => {
          const root = p.mode === 'inout' && x.args[i] ? placeOf(x.args[i])?.root : undefined;
          if (root !== undefined) steady.delete(root);
        });
      });
    eachStmtIn(f.body, (s) => {
      eachStmtExpr(s, seeCalls);
      if (s.s !== 'assign' && s.s !== 'assignOp') return;
      const root = placeOf(s.target)?.root;
      if (root !== undefined) steady.delete(root);
    });
    this.steady = steady;
  }

  placeOf(e: Expr): Place | undefined {
    const p = placeOf(e, this.steady);
    if (p === undefined || this.own.has(p.root)) return p;
    return { root: MODULE + p.root, path: p.path };
  }
}

type Replaced = Map<string, Place>;

function addCommon(into: Replaced, ends: readonly Replaced[]): void {
  const [first, ...rest] = ends;
  if (first === undefined) return;
  for (const [k, p] of first) if (rest.every((e) => e.has(k))) into.set(k, p);
}

class Walk {
  readonly writes = new Map<string, Place>();
  readonly always: Replaced = new Map();
  private mayHaveLeft = false;
  private readonly waiting: Map<string, readonly Stmt[]>;

  constructor(
    private readonly summaries: ReadonlyMap<string, Summary>,
    private readonly byName: ReadonlyMap<string, FuncDecl>,
    private readonly scope: Scope,
    waiting: ReadonlyMap<string, readonly Stmt[]> = new Map(),
  ) {
    this.waiting = new Map(waiting);
  }

  private runWaiting(name: string, replaced: Replaced): void {
    const statements = this.waiting.get(name);
    if (statements === undefined) return;
    this.waiting.delete(name);
    for (const s of statements) this.statement(s, replaced);
  }

  private write(p: Place, replaced: Replaced): void {
    if (![...replaced.values()].some((r) => surelyWithin(p, r))) this.writes.set(keyOf(p), p);
  }

  private call(x: Call, replaced: Replaced, atArgument: readonly Replaced[]): void {
    const callee = x.declRef === undefined ? undefined : this.byName.get(x.fn);
    if (callee === undefined) {
      if (atomicWriteRoot(x) === undefined) return;
      const target = this.scope.placeOf(x.args[0]!);
      if (target !== undefined)
        this.write({ root: target.root, path: [...target.path, ANY] }, replaced);
      return;
    }
    const summary = this.summaries.get(x.fn) ?? EMPTY;
    const step = (s: Step): Step => {
      const at = isUnknown(s) ? callee.params.findIndex((q) => s === `[*${q.name}]`) : -1;
      return x.args[at] === undefined ? s : stepOfIndex(x.args[at], this.scope.steady);
    };
    const here = (inside: Place): Place | undefined => {
      const p = { root: inside.root, path: inside.path.map(step) };
      if (p.root.startsWith(MODULE)) return p;
      const at = callee.params.findIndex((q) => q.name === p.root && q.mode === 'inout');
      const arg = x.args[at];
      const base = arg === undefined ? undefined : this.scope.placeOf(arg);
      return base === undefined ? undefined : { root: base.root, path: [...base.path, ...p.path] };
    };
    for (const p of summary.writes.values()) {
      const q = here(p);
      if (q !== undefined) this.write(q, this.whenPassed(x, callee, p, atArgument) ?? replaced);
    }
    for (const p of summary.replaces.values()) {
      const q = here(p);
      if (q !== undefined && !q.path.includes(ANY)) replaced.set(keyOf(q), q);
    }
  }

  private whenPassed(
    x: Call,
    callee: FuncDecl,
    p: Place,
    atArgument: readonly Replaced[],
  ): Replaced | undefined {
    const at = callee.params.findIndex((q) => q.name === p.root && q.mode === 'inout');
    const arg = x.args[at];
    return arg === undefined || isReadAtCall(arg) ? undefined : atArgument[at];
  }

  expr(e: Expr, replaced: Replaced): void {
    for (const name of runsFirst(e)) this.runWaiting(name, replaced);
    if (e.op === 'varref') this.runWaiting(e.name, replaced);
    if (e.op === 'select' || e.op === 'logical' || e.op === 'matchExpr') {
      const first = e.op === 'select' ? e.cond : e.op === 'logical' ? e.a : e.scrutinee;
      this.expr(first, replaced);
      const ends: Replaced[] = [];
      mapChildren(e, (c) => {
        if (c === first) return c;
        const end = new Map(replaced);
        this.expr(c, end);
        ends.push(end);
        return c;
      });
      if (e.op === 'select') addCommon(replaced, ends);
      return;
    }
    if (e.op === 'call') {
      const atArgument = e.args.map((a) => {
        this.expr(a, replaced);
        return new Map(replaced);
      });
      this.call(e, replaced, atArgument);
      return;
    }
    mapChildren(e, (c) => {
      this.expr(c, replaced);
      return c;
    });
  }

  private branches(s: Stmt, replaced: Replaced): void {
    const ends: Replaced[] = [];
    const run = (body: readonly Stmt[]): void => {
      const end = new Map(replaced);
      if (!this.body(body, end)) ends.push(end);
    };
    if (s.s === 'if') {
      for (const [k, a] of s.arms.entries()) {
        this.expr(a.cond, k === 0 ? replaced : new Map(replaced));
        run(a.body);
      }
      run(s.elseBody ?? []);
      addCommon(replaced, ends);
    } else if (s.s === 'switch') {
      this.expr(s.scrut, replaced);
      const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []].map(withoutLastBreak);
      for (const b of bodies) run(b);
      if (!bodies.some((b) => leaves(b, ['break']))) addCommon(replaced, ends);
    }
  }

  private statement(s: Stmt, replaced: Replaced): void {
    if (s.s === 'if' || s.s === 'switch') this.branches(s, replaced);
    else if (s.s === 'for') {
      const once = new Map(replaced);
      this.body([s.init], once);
      this.expr(s.cond, new Map(once));
      const first = new Map(once);
      this.body(s.body, first);
      this.body([s.update], new Map(leaves(s.body, ['continue']) ? once : first));
      if (runsWhole(s)) for (const [k, p] of first) replaced.set(k, p);
    } else eachStmtExpr(s, (e) => this.expr(e, replaced));
    if (s.s !== 'assign' && s.s !== 'assignOp') return;
    const target = this.scope.placeOf(s.target);
    if (target === undefined) return;
    this.write(target, replaced);
    if (s.s === 'assign') replaced.set(keyOf(target), target);
  }

  private unit(run: readonly Stmt[], replaced: Replaced): void {
    const start = new Map(replaced);
    const names = new Set<string>();
    for (const s of run) {
      const name = movedTempOf(s);
      if (name === undefined) continue;
      names.add(name);
      this.waiting.set(name, [...(this.waiting.get(name) ?? []), s]);
    }
    for (const s of run) if (movedTempOf(s) === undefined) this.statement(s, replaced);
    for (const name of names) {
      const end = new Map(start);
      this.runWaiting(name, end);
      for (const [k, p] of end) replaced.set(k, p);
    }
  }

  body(stmts: readonly Stmt[], replaced: Replaced, outermost = false): boolean {
    for (let i = 0, end = 0; i < stmts.length; i = end) {
      end = i + 1;
      while (end < stmts.length && runWithNext(stmts[end - 1]!, stmts[end]!)) end++;
      const run = stmts.slice(i, end);
      this.unit(run, replaced);
      if (outermost && !this.mayHaveLeft) for (const [k, p] of replaced) this.always.set(k, p);
      if (run.some((s) => s.s === 'return' || s.s === 'discard')) this.mayHaveLeft = true;
      if (run.some((s) => LEAVES.has(s.s))) return true;
    }
    return false;
  }
}

export class ObjectWrites {
  private readonly byName: ReadonlyMap<string, FuncDecl>;
  private readonly scopes = new Map<FuncDecl, Scope>();
  private summaries: Map<string, Summary> | undefined;

  constructor(private readonly funcs: readonly FuncDecl[]) {
    this.byName = new Map(funcs.map((f) => [f.name, f]));
  }

  private scopeOf(f: FuncDecl): Scope {
    let scope = this.scopes.get(f);
    if (scope === undefined) this.scopes.set(f, (scope = new Scope(f, this.byName)));
    return scope;
  }

  private settled(): ReadonlyMap<string, Summary> {
    if (this.summaries !== undefined) return this.summaries;
    const summaries = new Map<string, Summary>();
    this.summaries = summaries;
    const keys = (x: Summary): string =>
      JSON.stringify([[...x.writes.keys()].sort(), [...x.replaces.keys()].sort()]);
    for (let round = 0, grew = true; grew && round < this.funcs.length + 2; round++) {
      grew = false;
      for (const f of this.funcs) {
        const shared = new Set(f.params.filter((p) => p.mode === 'inout').map((p) => p.name));
        const { steady } = this.scopeOf(f);
        const given = f.params.filter((p) => p.mode !== 'inout' && steady.has(p.name));
        const indexes = new Set(given.map((p) => `[*${p.name}]`));
        const walk = new Walk(summaries, this.byName, this.scopeOf(f));
        walk.body(f.body, new Map(), true);
        const outside = [...walk.writes.values()].filter(
          (p) => p.root.startsWith(MODULE) || shared.has(p.root),
        );
        const next: Summary = {
          writes: new Map(
            outside.map((p) => seenFromOutside(p, indexes)).map((p) => [keyOf(p), p]),
          ),
          replaces: new Map(
            [...walk.always].filter(
              ([, p]) =>
                (p.root.startsWith(MODULE) || shared.has(p.root)) &&
                p.path.every((s) => !isUnknown(s) || indexes.has(s)),
            ),
          ),
        };
        if (keys(next) !== keys(summaries.get(f.name) ?? EMPTY)) grew = true;
        summaries.set(f.name, next);
      }
    }
    return summaries;
  }

  fateOf(
    object: Expr,
    later: readonly Expr[],
    caller: FuncDecl,
    waiting: ReadonlyMap<string, readonly Stmt[]>,
    isHidden = false,
  ): ObjectFate {
    const scope = this.scopeOf(caller);
    const place = isHidden ? hiddenPlaceOf(object) : scope.placeOf(object);
    if (place === undefined) return 'kept';
    const walk = new Walk(this.settled(), this.byName, scope, waiting);
    const replacedHere: Replaced = new Map();
    for (const e of later) walk.expr(e, replacedHere);
    let changed = false;
    let replaced = false;
    for (const w of walk.writes.values()) {
      if (w.root !== place.root || !mayMeet(w.path, place.path)) continue;
      if (w.path.length > place.path.length) changed = true;
      else replaced = true;
    }
    if (changed && replaced) return 'changed and replaced';
    if (replaced && surelyLost(place, replacedHere)) return 'surely replaced';
    return changed ? 'changed' : replaced ? 'replaced' : 'kept';
  }
}
