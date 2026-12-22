import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils.js';
import { atomicWriteRoot } from '../../../core/passes/effects.js';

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

export type ObjectFate = 'kept' | 'changed' | 'replaced' | 'changed and replaced';

const ANY = '[*]';
const EMPTY: Summary = { writes: new Map(), replaces: new Map() };

export function placeOf(e: Expr): Place | undefined {
  const path: Step[] = [];
  let at = e;
  for (;;) {
    if (at.op === 'varref' || at.op === 'param') return { root: at.name, path: path.reverse() };
    if (at.op === 'member') path.push(`.${at.field}`);
    else if (at.op === 'index') path.push(at.idx.op === 'lit' ? `[${String(at.idx.value)}]` : ANY);
    else return undefined;
    at = at.base;
  }
}

const keyOf = (p: Place): string => p.root + p.path.join('');

const mayMeet = (a: readonly Step[], b: readonly Step[]): boolean =>
  a.slice(0, b.length).every((s, i) => s === b[i] || s === ANY || b[i] === ANY);

const surelyWithin = (inner: Place, outer: Place): boolean =>
  inner.root === outer.root &&
  inner.path.length > outer.path.length &&
  outer.path.every((s, i) => s !== ANY && s === inner.path[i]);

class Walk {
  readonly writes = new Map<string, Place>();
  readonly always = new Map<string, Place>();
  private mayHaveLeft = false;

  constructor(
    private readonly summaries: ReadonlyMap<string, Summary>,
    private readonly byName: ReadonlyMap<string, FuncDecl>,
  ) {}

  private write(p: Place, replaced: Map<string, Place>): void {
    if (![...replaced.values()].some((r) => surelyWithin(p, r))) this.writes.set(keyOf(p), p);
  }

  private replace(p: Place, replaced: Map<string, Place>, sure: boolean): void {
    replaced.set(keyOf(p), p);
    if (sure && !this.mayHaveLeft) this.always.set(keyOf(p), p);
  }

  private call(x: Call, replaced: Map<string, Place>, sure: boolean): void {
    const callee = x.declRef === undefined ? undefined : this.byName.get(x.fn);
    if (callee === undefined) {
      if (atomicWriteRoot(x) === undefined) return;
      const target = placeOf(x.args[0]!);
      if (target !== undefined)
        this.write({ root: target.root, path: [...target.path, ANY] }, replaced);
      return;
    }
    const summary = this.summaries.get(x.fn) ?? EMPTY;
    const here = (p: Place): Place | undefined => {
      const at = callee.params.findIndex((q) => q.name === p.root);
      if (at < 0) return p;
      const arg = callee.params[at]!.mode === 'inout' ? x.args[at] : undefined;
      const base = arg === undefined ? undefined : placeOf(arg);
      return base === undefined ? undefined : { root: base.root, path: [...base.path, ...p.path] };
    };
    for (const p of summary.writes.values()) {
      const q = here(p);
      if (q !== undefined) this.write(q, replaced);
    }
    for (const p of summary.replaces.values()) {
      const q = here(p);
      if (q !== undefined) this.replace(q, replaced, sure);
    }
  }

  expr(e: Expr, replaced: Map<string, Place>, sure: boolean): void {
    if (e.op === 'select' || e.op === 'logical' || e.op === 'matchExpr') {
      const first = e.op === 'select' ? e.cond : e.op === 'logical' ? e.a : e.scrutinee;
      this.expr(first, replaced, false);
      mapChildren(e, (c) => {
        if (c !== first) this.expr(c, new Map(replaced), false);
        return c;
      });
      return;
    }
    mapChildren(e, (c) => {
      this.expr(c, replaced, sure);
      return c;
    });
    if (e.op === 'call') this.call(e, replaced, sure);
  }

  body(stmts: readonly Stmt[], replaced: Map<string, Place>, sure: boolean): void {
    for (const s of stmts) {
      const nested: Stmt[] = [];
      const branches = s.s === 'if' || s.s === 'for' || s.s === 'switch';
      eachStmtExpr(
        s,
        (e) => this.expr(e, branches ? new Map(replaced) : replaced, sure && !branches),
        (b) => nested.push(b),
      );
      if (s.s === 'if') {
        for (const a of s.arms) this.body(a.body, new Map(replaced), false);
        this.body(s.elseBody ?? [], new Map(replaced), false);
      } else if (s.s === 'switch') {
        for (const c of s.cases) this.body(c.body, new Map(replaced), false);
        this.body(s.defaultBody ?? [], new Map(replaced), false);
      } else if (nested.length > 0) this.body(nested, new Map(replaced), false);
      if (s.s === 'return') this.mayHaveLeft = true;
      if (s.s !== 'assign' && s.s !== 'assignOp') continue;
      const target = placeOf(s.target);
      if (target === undefined) continue;
      this.write(target, replaced);
      if (s.s === 'assign') this.replace(target, replaced, sure);
    }
  }
}

export class ObjectWrites {
  private readonly byName: ReadonlyMap<string, FuncDecl>;
  private summaries: Map<string, Summary> | undefined;

  constructor(private readonly funcs: readonly FuncDecl[]) {
    this.byName = new Map(funcs.map((f) => [f.name, f]));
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
        const own = new Set(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
        collectLocals(f.body, own);
        const walk = new Walk(summaries, this.byName);
        walk.body(f.body, new Map(), true);
        const outside = (m: ReadonlyMap<string, Place>): Map<string, Place> =>
          new Map([...m].filter(([, p]) => !own.has(p.root)));
        const next = { writes: outside(walk.writes), replaces: outside(walk.always) };
        if (keys(next) !== keys(summaries.get(f.name) ?? EMPTY)) grew = true;
        summaries.set(f.name, next);
      }
    }
    return summaries;
  }

  fateOf(object: Expr, later: readonly Expr[]): ObjectFate {
    const place = placeOf(object);
    if (place === undefined) return 'kept';
    const walk = new Walk(this.settled(), this.byName);
    const replacedHere = new Map<string, Place>();
    for (const e of later) walk.expr(e, replacedHere, true);
    let changed = false;
    let replaced = false;
    for (const w of walk.writes.values()) {
      if (w.root !== place.root || !mayMeet(w.path, place.path)) continue;
      if (w.path.length > place.path.length) changed = true;
      else replaced = true;
    }
    if (changed && replaced) return 'changed and replaced';
    return changed ? 'changed' : replaced ? 'replaced' : 'kept';
  }
}
