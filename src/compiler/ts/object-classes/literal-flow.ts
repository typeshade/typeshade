import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import { writtenPlaces, type WritesOfCalls } from './call-writes.js';
import {
  BUILT,
  ELSEWHERE,
  FRESH,
  SHARED,
  NONE,
  STALE_BY_NAME,
  STALE_OTHERWISE,
  isMark,
  isSame,
  join,
  shared,
  worse,
  type Level,
  type State,
} from './flow-state.js';
import { keepsAnArgument } from './kept-argument.js';
import type { CanHold } from './holders.js';
import { isStructOrArray, type Lowered } from './sole-name.js';
import { ownStorage, paramsOf, placeOf, type Place, type Step } from './written-while-held.js';

type Call = Expr & { readonly op: 'call' };
type Loop = Stmt & { readonly s: 'for' };

export interface CapturedObject {
  readonly name: string | undefined;
  readonly steps: readonly Step[];
  readonly reads: ReadonlySet<string> | undefined;
  readonly isVariable: boolean;
  readonly isSole: boolean;
  readonly isInCell: boolean;
  readonly isWrittenInside: boolean;
}

export interface FlowQuestion {
  readonly f: FuncDecl;
  readonly object: CapturedObject;
  readonly builds: (e: Expr) => boolean;
  readonly handedAt?: number;
  readonly handsTo?: ReadonlySet<string>;
  readonly held?: readonly string[];
  readonly isOtherWrite: (place: Place) => boolean;
  readonly isNewHere: (f: FuncDecl, name: string) => boolean;
  readonly canHold: CanHold;
  readonly lowered: Lowered;
  readonly writesOf: WritesOfCalls;
  readonly open?: ReadonlySet<string>;
}

export interface FlowAnswer {
  readonly isBuilt: boolean;
  readonly isStaleByName: boolean;
  readonly isStaleOtherwise: boolean;
  readonly leavesInResult: boolean;
  readonly leavesElsewhere: boolean;
  readonly leavesThrough: ReadonlySet<string>;
}

interface Held {
  level: Level;
}

function touches(place: Place, object: CapturedObject): boolean {
  if (place.steps.length === 0 && place.isExact) return object.isVariable;
  for (const [i, step] of object.steps.entries()) {
    const written = place.steps[i];
    if (i >= place.steps.length) return !place.isExact;
    if (step !== undefined && written !== undefined && step !== written) return false;
  }
  if (place.steps.length === object.steps.length) return !place.isExact;
  const field = place.steps[object.steps.length];
  return field === undefined || object.reads === undefined || object.reads.has(field);
}

class Flow {
  private state: State | undefined;
  private readonly temps: Held[] = [];
  private readonly loops: { breaks?: State | undefined; continues?: State | undefined }[] = [];
  private readonly own: ReadonlySet<string>;
  private readonly celled: ReadonlyMap<string, unknown>;
  private isBuilt = false;
  private readonly stale = new Set<Level>();
  private leavesInResult = false;
  private leavesElsewhere = false;
  private readonly leavesThrough = new Set<string>();

  constructor(private readonly q: FlowQuestion) {
    this.own = ownStorage(q.f);
    this.celled = celledIn(q.f.name);
    this.state = new Map((q.held ?? []).map((h) => [h, FRESH]));
  }

  answer(): FlowAnswer {
    this.body(this.q.f.body);
    this.end();
    return {
      isBuilt: this.isBuilt,
      isStaleByName: this.stale.has(STALE_BY_NAME),
      isStaleOtherwise: this.stale.has(STALE_OTHERWISE),
      leavesInResult: this.leavesInResult,
      leavesElsewhere: this.leavesElsewhere,
      leavesThrough: this.leavesThrough,
    };
  }

  private use(level: Level): void {
    if (level > FRESH) this.stale.add(level);
  }

  private end(): void {
    for (const [name, level] of this.state ?? []) {
      if (name === ELSEWHERE) this.leavesElsewhere = true;
      const param = this.q.f.params.find((p) => p.name === name);
      if (param?.mode !== 'inout') continue;
      this.use(level);
      this.leavesThrough.add(name);
    }
    this.state = undefined;
  }

  private hold(root: string | undefined, level: Level): void {
    if (level === NONE || this.state === undefined) return;
    const isHere = root !== undefined && this.own.has(root) && !this.celled.has(root);
    const at = isHere ? root : ELSEWHERE;
    if (!isHere) {
      this.leavesElsewhere = true;
      this.use(level);
    }
    this.state.set(at, worse(level, this.state.get(at) ?? NONE));
  }

  private replace(name: string, level: Level): void {
    if (!this.celled.has(name)) this.state?.delete(name);
    this.hold(name, level);
  }

  private kindOf(place: Place): Level {
    const { object, isOtherWrite } = this.q;
    if (place.root !== undefined && place.root === object.name)
      return !object.isInCell && touches(place, object) ? STALE_BY_NAME : NONE;
    if (!isOtherWrite(place)) return NONE;
    const { root } = place;
    const isAlone =
      root !== undefined &&
      this.state?.has(shared(root)) !== true &&
      this.q.isNewHere(this.q.f, root);
    return isAlone ? NONE : STALE_OTHERWISE;
  }

  private write(kind: Level): void {
    if (kind === NONE || this.state === undefined) return;
    for (const t of this.temps) if (t.level !== NONE) t.level = worse(t.level, kind);
    for (const [name, level] of this.state) {
      if (isMark(name)) continue;
      if (name === ELSEWHERE) this.use(kind);
      this.state.set(name, worse(level, kind));
    }
  }

  private forget(): void {
    if (!this.q.object.isSole) return;
    for (const [name, level] of this.state ?? [])
      if (level === FRESH && !name.startsWith(SHARED)) this.state?.delete(name);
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
    const { object, canHold } = this.q;
    const isSplit = object.isWrittenInside && !object.isInCell && this.state?.has(BUILT) === true;
    if (isSplit && root === object.name) this.use(STALE_BY_NAME);
    if (isStructOrArray(e.type)) this.state?.set(shared(root), FRESH);
    if (!canHold(e.type)) return NONE;
    const level = this.state?.get(root) ?? NONE;
    this.use(level);
    return level;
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
      this.state?.set(BUILT, FRESH);
      return worse(FRESH, ...levels);
    }
    return this.q.canHold(e.type) ? worse(...levels) : NONE;
  }

  private call(e: Call): Level {
    const { q } = this;
    const depth = this.temps.length;
    const builds = q.builds(e);
    const copy: Held = { level: NONE };
    const args = e.args.map((a, i) => {
      const held: Held = { level: NONE };
      this.temps.push(held);
      held.level = this.value(a);
      if (builds && i === (q.handedAt ?? 0)) {
        copy.level = FRESH;
        this.temps.push(copy);
      }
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
    if (builds) this.isBuilt = true;
    if (builds) this.state.set(BUILT, FRESH);
    const params = paramsOf(e, q.lowered.funcs);
    params.forEach((p, i) => {
      const to = e.args[i];
      if (p.mode !== 'inout' || to === undefined || !q.canHold(p.type)) return;
      const { root } = placeOf(to);
      this.hold(root, after);
      if (builds && q.handsTo?.has(p.name) === true) this.hold(root, copy.level);
    });
    if (builds && q.handsTo?.has(ELSEWHERE) === true) this.hold(undefined, copy.level);
    if (after !== NONE && keepsAnArgument(e.fn, q.lowered.funcs, q.canHold))
      this.hold(undefined, after);
    return q.canHold(e.type) ? worse(after, copy.level) : NONE;
  }

  private isReadFirst(e: Call, args: readonly Held[], kind: Level): boolean {
    const { q } = this;
    const callee = q.lowered.funcs.get(e.fn);
    const open = q.open ?? new Set<string>();
    if (kind !== STALE_BY_NAME || callee === undefined || callee.body.length === 0) return false;
    const taken = callee.params.filter((p, i) => {
      const arg = e.args[i];
      return p.mode === 'inout' && arg !== undefined && placeOf(arg).root === q.object.name;
    });
    const held = callee.params.filter((_, i) => args[i]!.level !== NONE).map((p) => p.name);
    const [param] = taken;
    if (taken.length !== 1 || param === undefined || held.includes(param.name)) return false;
    const key = `${callee.name} ${param.name} ${held.join()}`;
    if (open.has(key)) return false;
    const { steps } = placeOf(e.args[callee.params.indexOf(param)]!);
    if (steps.some((s, i) => s === undefined || s !== q.object.steps[i])) return false;
    const inside = new Flow({
      ...q,
      f: callee,
      object: { ...q.object, name: param.name, steps: q.object.steps.slice(steps.length) },
      builds: () => false,
      held,
      open: new Set([...open, key]),
    }).answer();
    return !inside.isStaleByName && !inside.isStaleOtherwise;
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
    this.write(this.kindOf(place));
    this.temps.pop();
    const isWhole = place.root !== undefined && place.steps.length === 0;
    if (this.isReplaced(place)) this.forget();
    if (isWhole) this.replace(place.root!, held.level);
    else this.hold(place.root, held.level);
  }

  private isReplaced({ root, steps }: Place): boolean {
    const { object } = this.q;
    if (object.isVariable || root === undefined || root !== object.name) return false;
    return steps.every((s, i) => s !== undefined && s === object.steps[i]);
  }

  private declare(name: string, expr: Expr | undefined): void {
    const level = expr === undefined ? NONE : this.value(expr);
    if (name === this.q.object.name) this.forget();
    this.state?.delete(shared(name));
    this.replace(name, level);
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
      if (level !== NONE) this.leavesInResult = true;
      this.end();
    } else if (s.s === 'if') this.choose(s);
    else if (s.s === 'for') this.loop(s);
    else if (s.s === 'switch') this.pick(s);
    else if (s.s === 'break' || s.s === 'continue') this.jump(s.s);
    else if (s.s === 'discard') this.state = undefined;
    else eachStmtExpr(s, (e) => void this.value(e));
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

export function flowOf(q: FlowQuestion): FlowAnswer {
  const answer = new Flow(q).answer();
  if (answer.isBuilt) return answer;
  const { isStaleByName, isStaleOtherwise } = new Flow({ ...q, held: [ELSEWHERE] }).answer();
  return { ...answer, isStaleByName, isStaleOtherwise, leavesElsewhere: true };
}
