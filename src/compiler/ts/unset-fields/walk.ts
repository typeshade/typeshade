import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { SELF } from '../receiver-name.js';
import { superCopyOf } from '../lower/class-methods/construction-marks.js';
import {
  ELEMENT,
  OBJECT,
  tagOf,
  either,
  isUnset,
  levelsOn,
  keptIn,
  reasonsOf,
  keyOf,
  partOf,
  partsOf,
  withPart,
  withParts,
  withoutTags,
  type Shape,
} from './shape.js';
import { Entries } from './entries.js';
import { fieldWritten } from './field-written.js';
import type { ObjectRules } from './object-rules.js';
import { State } from './state.js';
import { restored, splitFor, touchedFields, type Touched } from './touched-fields.js';

type Call = Extract<Expr, { op: 'call' }>;

interface Frame {
  readonly f: FuncDecl;
  readonly object: string;
  readonly returns: { readonly value: Shape; readonly state: State }[];
  breaks: State[];
  continues: State[];
  span: SourceSpan | undefined;
  readonly supers: Set<string>;
  readonly built: string | undefined;
}

export interface Effect {
  readonly value: Shape;
  readonly state: State;
}

const MOST_TURNS = 128;

const isGenerated = (f: FuncDecl): boolean => f.span === undefined;

export class UnsetWalk {
  private readonly known = new Map<string, Effect>();
  private readonly begun = new Set<string>();
  private readonly running = new Set<string>();
  private meetsRunning = false;
  private hasChanged = false;
  private touched: ReadonlyMap<string, Touched> | undefined;
  private readonly entries = new Entries();

  constructor(
    private readonly byName: ReadonlyMap<string, FuncDecl>,
    private readonly rules: ObjectRules,
    private readonly keepers?: ReadonlySet<string>,
  ) {}

  settle(f: FuncDecl): Effect {
    for (let round = 0; ; round++) {
      this.begun.clear();
      this.entries.clear();
      this.meetsRunning = false;
      this.hasChanged = false;
      const effect = this.run(f, f.name);
      if (!this.meetsRunning || !this.hasChanged || round >= MOST_TURNS) return effect;
    }
  }

  private run(f: FuncDecl, object: string, handed: readonly Shape[] = [], caller?: State): Effect {
    const args = this.entries.argumentsOf(f, handed);
    const params = f.params.map((p, i) => [p.name, args[i]!] as const);
    const state = State.entering(params, caller, this.touchedBy(f).names);
    const start = this.rules.startOf(f, object);
    const levels = this.rules.levelsOf(f);
    const made = f.body.find((s) => s.s === 'var' && s.name === SELF);
    const isPlain =
      start === undefined &&
      state.key === '|' &&
      caller !== undefined &&
      this.keepers?.has(f.name) !== true;
    if (isPlain && levels === undefined) return { value: 'set', state };
    const key = `${levels === undefined ? '' : object}:${f.name}(${state.key})`;
    const known = this.known.get(key);
    if (this.begun.has(key)) {
      if (this.running.has(key)) this.meetsRunning = true;
      return known ?? { value: 'set', state: state.allSet() };
    }
    this.begun.add(key);
    this.running.add(key);
    const frame: Frame = {
      f,
      object,
      returns: [],
      breaks: [],
      continues: [],
      span: f.span,
      supers: new Set(),
      built: levels !== undefined && made?.s === 'var' ? made.name : undefined,
    };
    const isDeclared = start !== undefined && made?.s === 'var';
    if (isDeclared) state.declare(made.name, start);
    const body = isDeclared ? f.body.filter((s) => s !== made) : f.body;
    let level = levels?.startLevel ?? 0;
    const stepTo = (next: number): void => {
      if (made?.s !== 'var' || next >= level) return;
      state.write(made.name, this.rules.stepTo(f, state.read(made.name), level, next, object));
      level = next;
    };
    const goesOn = body.every((s) => {
      if (levels !== undefined && s.s !== 'return') stepTo(this.rules.levelAt(f, s));
      return this.block([s], state, frame);
    });
    if (goesOn) frame.returns.push({ value: 'set', state: state.copy() });
    const value = frame.returns.map((r) => r.value).reduce(either, 'set');
    if (frame.returns.length > 0) state.become(frame.returns.map((r) => r.state));
    const given =
      levels === undefined ? value : this.rules.stepTo(f, value, level, levels.level, object);
    const effect: Effect = { value: isPlain ? 'set' : given, state };
    this.hasChanged ||=
      known === undefined ||
      keyOf(known.value) !== keyOf(effect.value) ||
      known.state.key !== state.key;
    this.known.set(key, effect);
    this.running.delete(key);
    return effect;
  }

  private touchedBy(f: FuncDecl): Touched {
    this.touched ??= touchedFields(this.byName);
    return this.touched.get(f.name)!;
  }

  private refuse(s: Shape, at: SourceSpan | undefined): Shape {
    if (!isUnset(s)) return s;
    this.rules.refuse(reasonsOf(s), at);
    return 'set';
  }

  private member(e: Extract<Expr, { op: 'member' }>, st: State, fr: Frame): Shape {
    return partOf(this.read(e.base, st, fr), e.field);
  }

  private read(e: Expr, st: State, fr: Frame): Shape {
    switch (e.op) {
      case 'param':
      case 'varref':
        return st.read(e.name);
      case 'member': {
        const at = e.base.op === 'call' ? (e.base.span ?? fr.span) : fr.span;
        return this.refuse(this.member(e, st, fr), at);
      }
      case 'index': {
        const base = this.read(e.base, st, fr);
        this.read(e.idx, st, fr);
        return this.refuse(partOf(base, ELEMENT), fr.span);
      }
      case 'construct':
        return this.construct(e, st, fr);
      case 'select':
        this.read(e.cond, st, fr);
        return either(this.read(e.ifTrue, st, fr), this.read(e.ifFalse, st, fr));
      case 'matchExpr':
        this.read(e.scrutinee, st, fr);
        return [...e.cases.map(([, v]) => v), e.default]
          .map((v) => this.read(v, st, fr))
          .reduce(either);
      case 'call':
        return this.call(e, st, fr);
      default:
        mapChildren(e, (c) => {
          this.read(c, st, fr);
          return c;
        });
        return 'set';
    }
  }

  private construct(e: Extract<Expr, { op: 'construct' }>, st: State, fr: Frame): Shape {
    if (e.type.kind === 'array') {
      return partsOf([[ELEMENT, e.args.map((a) => this.read(a, st, fr)).reduce(either, 'set')]]);
    }
    const names = e.type.kind === 'struct' ? this.rules.fieldsOf(e.type.name) : undefined;
    const parts = e.args.map((a, i) => {
      const name = names?.[i] ?? String(i);
      const isCopy = a.op === 'member' && (a.field === name || isGenerated(fr.f));
      return [name, isCopy ? this.member(a, st, fr) : this.read(a, st, fr)] as const;
    });
    if (names === undefined) return 'set';
    const a = isGenerated(fr.f) ? e.args[0] : undefined;
    const tag = a?.op === 'member' ? tagOf(this.placeOf(a.base, st)) : 'set';
    return partsOf([...parts, [OBJECT, tag]]);
  }

  private call(e: Call, st: State, fr: Frame): Shape {
    const outer = fr.span;
    fr.span = e.span ?? outer;
    const args = e.args.map((a) => this.read(a, st, fr));
    const callee = this.byName.get(e.fn);
    if (callee === undefined) {
      fr.span = outer;
      return 'set';
    }
    const isWhole = this.rules.isWhole(fr.f, callee);
    const object = isWhole ? callee.name : fr.object;
    if (args[0] !== undefined) this.rules.refuseMember(callee, args[0], fr.span);
    const touched = this.touchedBy(callee);
    const handed = args.map((arg) => splitFor(touched, arg));
    const { value, state } = this.run(
      callee,
      object,
      handed.map(({ given }) => given),
      st,
    );
    st.takeGlobalsOf(state);
    if (isWhole) st.forget(object);
    callee.params.forEach((p, i) => {
      if (p.mode !== 'inout' || isUnset(this.placeOf(e.args[i]!, st))) return;
      const left = withParts(state.read(p.name), handed[i]!.kept);
      this.write(e.args[i]!, isWhole ? withoutTags(left, object) : left, st, fr);
    });
    fr.span = outer;
    const given = restored(touched, value, handed);
    return isWhole ? withoutTags(this.rules.finished(given), object) : given;
  }

  private noteSet(target: Expr, value: Shape, st: State, isCopy = false): void {
    if (this.keepers !== undefined || target.op !== 'member' || isUnset(value)) return;
    const { base } = target;
    const holder = this.placeOf(base, st);
    if (!isCopy) for (const at of levelsOn(holder)) this.rules.noteWrite(at, target.field);
    const before = isUnset(holder) ? 'set' : partOf(holder, target.field);
    if (!isUnset(before)) return;
    reasonsOf(before).forEach((reason) => this.rules.noteSet(reason));
  }

  private placeOf(e: Expr, st: State): Shape {
    if (e.op === 'param' || e.op === 'varref') return st.read(e.name);
    return e.op === 'member' ? partOf(this.placeOf(e.base, st), e.field) : 'set';
  }

  private readForPart(base: Expr, st: State, fr: Frame): Shape {
    const place = this.placeOf(base, st);
    const isOwn = isUnset(place) && reasonsOf(place).every((reason) => reason.isOwn === true);
    return isOwn ? place : this.read(base, st, fr);
  }

  private write(target: Expr, value: Shape, st: State, fr: Frame): void {
    if (target.op === 'varref' || target.op === 'param') st.write(target.name, value);
    else if (target.op === 'member' || target.op === 'index') {
      const { base } = target;
      const from = this.readForPart(base, st, fr);
      const step = target.op === 'member' ? target.field : ELEMENT;
      if (target.op === 'index') this.read(target.idx, st, fr);
      if (isUnset(this.placeOf(base, st))) return;
      const part = target.op === 'member' ? value : either(partOf(from, step), value);
      if (base.type.kind === 'struct' || base.type.kind === 'array') {
        this.write(base, withPart(from, step, part), st, fr);
      }
    }
  }

  private markCopies(target: Expr, st: State, fr: Frame): void {
    const { root, field } = fieldWritten(target);
    if (root === undefined || root !== fr.built || field === undefined) return;
    st.markCopies(fr.object, field, root, this.rules.changedAfter(fr.f, field, fr.object));
  }

  private copiesSuper(target: Expr, made: Expr, st: State, fr: Frame): boolean {
    const callee = superCopyOf(target);
    if (callee === undefined || made.op !== 'varref') return false;
    if (!fr.supers.has(made.name)) {
      fr.supers.add(made.name);
      st.write(made.name, this.rules.afterSuper(fr.f, callee, st.read(made.name), fr.object));
    }
    return true;
  }

  private block(body: readonly Stmt[], st: State, fr: Frame): boolean {
    return body.every((s) => {
      const outer = fr.span;
      fr.span = s.span ?? outer;
      const goesOn = this.statement(s, st, fr);
      fr.span = outer;
      return goesOn;
    });
  }

  private branches(bodies: readonly (readonly Stmt[])[], st: State, fr: Frame): boolean {
    const ends = bodies.flatMap((body) => {
      const end = st.copy();
      return this.block(body, end, fr) ? [end] : [];
    });
    if (ends.length > 0) st.become(ends);
    return ends.length > 0;
  }

  private statement(s: Stmt, st: State, fr: Frame): boolean {
    switch (s.s) {
      case 'let':
        st.declare(s.name, this.read(s.expr, st, fr));
        return true;
      case 'var':
        st.declare(s.name, s.init === undefined ? 'set' : this.read(s.init, st, fr));
        return true;
      case 'assign': {
        const { target, expr } = s;
        const isCopy =
          expr.op === 'member' &&
          (this.copiesSuper(target, expr.base, st, fr) || isGenerated(fr.f));
        const value = isCopy ? this.member(expr, st, fr) : this.read(expr, st, fr);
        const isKept = target.op === 'varref' && !st.hasLocal(target.name);
        this.noteSet(target, value, st, isCopy);
        this.write(target, isKept ? keptIn(target.name, value) : value, st, fr);
        if (!isCopy) this.markCopies(target, st, fr);
        return true;
      }
      case 'assignOp':
        this.read(s.target, st, fr);
        this.read(s.expr, st, fr);
        this.noteSet(s.target, 'set', st);
        this.write(s.target, 'set', st, fr);
        this.markCopies(s.target, st, fr);
        return true;
      case 'if': {
        for (const a of s.arms) this.read(a.cond, st, fr);
        return this.branches([...s.arms.map((a) => a.body), s.elseBody ?? []], st, fr);
      }
      case 'switch': {
        this.read(s.scrut, st, fr);
        const outer = fr.breaks;
        fr.breaks = [];
        const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
        const goesOn = this.branches(bodies, st, fr);
        const ends = [...(goesOn ? [st.copy()] : []), ...fr.breaks];
        fr.breaks = outer;
        if (ends.length > 0) st.become(ends);
        return ends.length > 0;
      }
      case 'for':
        return this.loop(s, st, fr);
      case 'return':
        fr.returns.push({
          value: s.expr === undefined ? 'set' : this.read(s.expr, st, fr),
          state: st.copy(),
        });
        return false;
      case 'break':
        fr.breaks.push(st.copy());
        return false;
      case 'continue':
        fr.continues.push(st.copy());
        return false;
      case 'discard':
        return false;
      default:
        eachStmtExpr(s, (e) => void this.read(e, st, fr));
        return true;
    }
  }

  private loop(s: Extract<Stmt, { s: 'for' }>, st: State, fr: Frame): boolean {
    this.block([s.init], st, fr);
    const [outerBreaks, outerContinues] = [fr.breaks, fr.continues];
    fr.breaks = [];
    const isEndless = s.cond.op === 'lit' && s.cond.value === true;
    let runsOnce = (s.counted?.trips ?? 0) > 0;
    let exits: State[] = [];
    for (let turn = 0, before = ''; turn < MOST_TURNS && before !== st.key; turn++) {
      before = st.key;
      this.read(s.cond, st, fr);
      const head = st.copy();
      if (!runsOnce && !isEndless) exits = [head];
      fr.continues = [];
      const goesOn = this.block(s.body, st, fr);
      const ends = [...(goesOn ? [st.copy()] : []), ...fr.continues];
      if (ends.length === 0) break;
      st.become(ends);
      this.block([s.update], st, fr);
      if (runsOnce) {
        runsOnce = false;
        before = '';
        exits = [st.copy()];
      } else st.become([head, st.copy()]);
      if (!isEndless) exits.push(st.copy());
    }
    const after = [...exits, ...fr.breaks];
    [fr.breaks, fr.continues] = [outerBreaks, outerContinues];
    if (after.length > 0) st.become(after);
    return after.length > 0;
  }
}
