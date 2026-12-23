import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import { writtenPlaces, type Written } from './param-writes.js';
import type { FlowAnswer, FlowQuestion, CapturedObject } from './flow-question.js';
import {
  ELSEWHERE,
  FRESH,
  NONE,
  STALE,
  isSame,
  join,
  worse,
  type Level,
  type State,
} from './flow-state.js';
import { keepsAnArgument } from './kept-argument.js';
import { isStructOrArray } from './known-uses.js';
import { ownStorage, paramsOf, placeOf } from './lowered-places.js';

type Call = Expr & { readonly op: 'call' };
type Loop = Stmt & { readonly s: 'for' };

interface Held {
  level: Level;
}

function touches({ steps }: Written, { reads }: CapturedObject): boolean {
  if (steps.length === 0) return true;
  const [field] = steps;
  return field === undefined || reads === undefined || reads.has(field);
}

class Flow {
  private state: State | undefined;
  private readonly temps: Held[] = [];
  private readonly loops: { breaks?: State | undefined; continues?: State | undefined }[] = [];
  private readonly own: ReadonlySet<string>;
  private readonly copies = new Set<string>();
  private readonly celled: ReadonlyMap<string, unknown>;
  private isBuilt = false;
  private isStale = false;
  private leaves = false;

  constructor(private readonly q: FlowQuestion) {
    this.own = ownStorage(q.f);
    this.celled = celledIn(q.f.name);
    this.state = new Map((q.held ?? []).map((h) => [h, FRESH]));
  }

  answer(): FlowAnswer {
    this.body(this.q.f.body);
    this.end();
    return { isBuilt: this.isBuilt, isStale: this.isStale, leaves: this.leaves };
  }

  private use(level: Level): void {
    if (level === STALE) this.isStale = true;
  }

  private end(): void {
    for (const [name, level] of this.state ?? []) {
      if (name === ELSEWHERE) this.leaves = true;
      const param = this.q.f.params.find((p) => p.name === name);
      if (param?.mode !== 'inout') continue;
      this.use(level);
      this.leaves = true;
    }
    this.state = undefined;
  }

  private hold(root: string | undefined, level: Level): void {
    if (level === NONE || this.state === undefined) return;
    const isHere = root !== undefined && this.own.has(root) && !this.celled.has(root);
    const at = isHere ? root : ELSEWHERE;
    if (!isHere) {
      this.leaves = true;
      this.use(level);
    }
    this.state.set(at, worse(level, this.state.get(at) ?? NONE));
  }

  private replace(name: string, level: Level): void {
    if (!this.celled.has(name)) this.state?.delete(name);
    this.hold(name, level);
  }

  private kindOf(place: Written): Level {
    const { object } = this.q;
    if (place.root !== object.name || object.isInCell) return NONE;
    return touches(place, object) ? STALE : NONE;
  }

  private write(kind: Level): void {
    if (kind === NONE || this.state === undefined) return;
    for (const t of this.temps) if (t.level !== NONE) t.level = worse(t.level, kind);
    for (const [name, level] of this.state) {
      if (name === ELSEWHERE) this.use(kind);
      this.state.set(name, worse(level, kind));
    }
  }

  private forget(): void {
    for (const [name, level] of this.state ?? []) if (level === FRESH) this.state?.delete(name);
  }

  private place(e: Expr): void {
    for (let at = e; at.op === 'member' || at.op === 'index'; at = at.base) {
      if (at.op === 'index') this.value(at.idx);
      const { base } = at;
      const isPlace =
        base.op === 'member' || base.op === 'index' || base.op === 'varref' || base.op === 'param';
      if (!isPlace) this.value(base);
    }
  }

  private read(e: Expr): Level {
    this.place(e);
    const { root } = placeOf(e);
    if (root === undefined) return NONE;
    const isOfCopy = this.copies.has(root);
    if (!isOfCopy && !this.q.canHold(e.type)) return NONE;
    const level = this.state?.get(root) ?? NONE;
    this.use(level);
    return isOfCopy && !isStructOrArray(e.type) ? NONE : level;
  }

  private value(e: Expr): Level {
    if (this.state === undefined) return NONE;
    if (e.op === 'varref' || e.op === 'param' || e.op === 'member' || e.op === 'index')
      return this.read(e);
    if (e.op === 'call') return this.call(e);
    const depth = this.temps.length;
    mapChildren(e, (c) => {
      const held: Held = { level: NONE };
      this.temps.push(held);
      held.level = this.value(c);
      return c;
    });
    const levels = this.temps.splice(depth).map((t) => t.level);
    if (this.q.builds(e)) {
      this.isBuilt = true;
      return worse(FRESH, ...levels);
    }
    return this.q.canHold(e.type) ? worse(...levels) : NONE;
  }

  private call(e: Call): Level {
    const { q } = this;
    const depth = this.temps.length;
    const args = e.args.map((a) => {
      const held: Held = { level: NONE };
      this.temps.push(held);
      held.level = this.value(a);
      return held;
    });
    this.temps.length = depth;
    if (this.state === undefined) return NONE;
    for (const a of args) this.use(a.level);
    const carried = worse(...args.map((a) => a.level));
    const places = writtenPlaces(e, q.lowered, q.writesOf);
    const kind = worse(...places.map((p) => this.kindOf(p)));
    if (kind !== NONE && carried !== NONE && !this.isReadFirst(e, args, kind)) this.use(kind);
    this.write(kind);
    const after = carried === NONE ? NONE : worse(carried, kind);
    const params = paramsOf(e, q.lowered.funcs);
    params.forEach((p, i) => {
      const to = e.args[i];
      if (p.mode !== 'inout' || to === undefined || !q.canHold(p.type)) return;
      this.hold(placeOf(to).root, after);
    });
    if (after !== NONE && keepsAnArgument(e.fn, q.lowered.funcs, q.canHold))
      this.hold(undefined, after);
    return q.canHold(e.type) ? after : NONE;
  }

  private isReadFirst(e: Call, args: readonly Held[], kind: Level): boolean {
    const { q } = this;
    const callee = q.lowered.funcs.get(e.fn);
    const open = q.open ?? new Set<string>();
    if (kind !== STALE || callee === undefined || callee.body.length === 0) return false;
    const taken = callee.params.filter((p, i) => {
      const arg = e.args[i];
      return p.mode === 'inout' && arg !== undefined && placeOf(arg).root === q.object.name;
    });
    const held = callee.params.filter((_, i) => args[i]!.level !== NONE).map((p) => p.name);
    const [param] = taken;
    if (taken.length !== 1 || param === undefined || held.includes(param.name)) return false;
    const key = `${callee.name} ${param.name} ${held.join()}`;
    if (open.has(key)) return false;
    if (placeOf(e.args[callee.params.indexOf(param)]!).steps.length > 0) return false;
    const inside = new Flow({
      ...q,
      f: callee,
      object: { ...q.object, name: param.name },
      builds: () => false,
      held,
      open: new Set([...open, key]),
    }).answer();
    return !inside.isStale;
  }

  private body(stmts: readonly Stmt[]): void {
    for (const s of stmts) if (this.state !== undefined) this.statement(s);
  }

  private branch(from: State | undefined, stmts: readonly Stmt[]): State | undefined {
    this.state = from === undefined ? undefined : new Map(from);
    this.body(stmts);
    return this.state;
  }

  private store(target: Expr, expr: Expr): void {
    this.place(target);
    const held: Held = { level: NONE };
    this.temps.push(held);
    held.level = this.value(expr);
    const place = placeOf(target);
    this.noteCopy(place.root, expr, held.level);
    this.write(this.kindOf(place));
    this.temps.pop();
    const isWhole = place.root !== undefined && place.steps.length === 0;
    if (isWhole) this.replace(place.root!, held.level);
    else this.hold(place.root, held.level);
  }

  private declare(name: string, expr: Expr | undefined): void {
    const level = expr === undefined ? NONE : this.captured(name, expr) || this.value(expr);
    if (expr !== undefined) this.noteCopy(name, expr, level);
    if (name === this.q.object.name) this.forget();
    this.replace(name, level);
  }

  private captured(name: string, expr: Expr): Level {
    const { f, object } = this.q;
    const { root } = placeOf(expr);
    const isCapture = object.copies.some((c) => c.f === f && c.name === name);
    return isCapture && root !== undefined ? (this.state?.get(root) ?? NONE) : NONE;
  }

  private noteCopy(name: string | undefined, expr: Expr, level: Level): void {
    if (name !== undefined && level !== NONE && !this.q.canHold(expr.type)) this.copies.add(name);
  }

  private statement(s: Stmt): void {
    if (s.s === 'let') this.declare(s.name, s.expr);
    else if (s.s === 'var') this.declare(s.name, s.init);
    else if (s.s === 'assign') this.store(s.target, s.expr);
    else if (s.s === 'assignOp') {
      this.value(s.target);
      this.value(s.expr);
      this.write(this.kindOf(placeOf(s.target)));
    } else if (s.s === 'return') {
      const level = s.expr === undefined ? NONE : this.value(s.expr);
      this.use(level);
      if (level !== NONE) this.leaves = true;
      this.end();
    } else if (s.s === 'if') this.choose(s);
    else if (s.s === 'for') this.loop(s);
    else if (s.s === 'switch') this.pick(s);
    else if (s.s === 'break' || s.s === 'continue') this.jump(s.s);
    else if (s.s === 'discard') this.state = undefined;
    else if (s.s === 'call') this.value(s.expr);
    else this.use(STALE);
  }

  private choose(s: Stmt & { readonly s: 'if' }): void {
    let out: State | undefined;
    for (const arm of s.arms) {
      this.value(arm.cond);
      const otherwise = this.state;
      out = join(out, this.branch(otherwise, arm.body));
      this.state = otherwise;
    }
    this.state = join(out, this.branch(this.state, s.elseBody ?? []));
  }

  private pick(s: Stmt & { readonly s: 'switch' }): void {
    this.value(s.scrut);
    const from = this.state;
    const inner: Flow['loops'][number] = {};
    this.loops.push(inner);
    let out = this.branch(from, s.defaultBody ?? []);
    for (const c of s.cases) out = join(out, this.branch(from, c.body));
    this.loops.pop();
    const outer = this.loops.at(-1);
    if (outer !== undefined) {
      outer.breaks = join(outer.breaks, inner.breaks);
      outer.continues = join(outer.continues, inner.continues);
    }
    this.state = join(out, inner.breaks);
  }

  private jump(to: 'break' | 'continue'): void {
    const at = this.loops.at(-1);
    if (at !== undefined && to === 'break') at.breaks = join(at.breaks, this.state);
    if (at !== undefined && to === 'continue') at.continues = join(at.continues, this.state);
    this.state = undefined;
  }

  private loop(s: Loop): void {
    this.statement(s.init);
    let start = this.state;
    for (;;) {
      this.state = start === undefined ? undefined : new Map(start);
      this.value(s.cond);
      const leaves = this.state;
      const inner: Flow['loops'][number] = {};
      this.loops.push(inner);
      const through = this.branch(leaves, s.body);
      this.loops.pop();
      this.state = join(through, inner.continues);
      if (this.state !== undefined) this.statement(s.update);
      const again = join(start, this.state);
      this.state = join(leaves, inner.breaks);
      if (isSame(again, start)) return;
      start = again;
    }
  }
}

export const flowOf = (q: FlowQuestion): FlowAnswer => new Flow(q).answer();
