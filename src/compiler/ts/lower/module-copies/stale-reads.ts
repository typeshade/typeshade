import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { movedTempOf, runsFirst } from '../../sequence/moved.js';
import { unitsOf, Waiting } from '../../sequence/waiting.js';
import type { ObjectEffects } from './effects.js';
import { addMoves, isGone, movedOnward, writesIntoMoved, type Move } from './moves.js';
import {
  chainOf,
  isObject,
  isPresenceTest,
  NEW_OBJECT,
  placeKey,
  replaces,
  stepsInside,
  stepsMeet,
  within,
  type Place,
} from './place.js';

export interface CopyOfModule {
  readonly statement: Stmt | undefined;
  readonly name: string;
  readonly type: ShaderType;
  readonly objects: readonly Place[];
}

export interface WriteSeen {
  readonly place: Place;
  readonly by: string | undefined;
}

export interface StaleArgument {
  readonly param: number;
  readonly write: WriteSeen;
  readonly steps: Place['steps'];
}

interface Since {
  readonly writes: readonly WriteSeen[];
  readonly gone: readonly Place[];
  readonly moved: readonly Move[];
}

type State = ReadonlyMap<CopyOfModule, Since>;

const NOTHING_YET: Since = { writes: [], gone: [], moved: [] };

interface Loop {
  readonly breaks: State[];
  readonly continues: State[];
}

function joinSince(a: Since, b: Since): Since {
  const known = new Set(a.writes.map((w) => placeKey(w.place)));
  const both = new Set(b.gone.map(placeKey));
  return {
    writes: [...a.writes, ...b.writes.filter((w) => !known.has(placeKey(w.place)))],
    gone: a.gone.filter((place) => both.has(placeKey(place))),
    moved: addMoves(a.moved, b.moved),
  };
}

function join(states: readonly (State | undefined)[]): State | undefined {
  const live = states.filter((s): s is State => s !== undefined);
  if (live.length === 0) return undefined;
  const out = new Map<CopyOfModule, Since>();
  for (const state of live) {
    for (const [copy, since] of state) {
      const known = out.get(copy);
      out.set(copy, known === undefined ? since : joinSince(known, since));
    }
  }
  return out;
}

const movesIn = (state: State): number =>
  [...state.values()].reduce((sum, { moved }) => sum + moved.length, 0);

export class StaleReads {
  readonly arguments = new Map<string, StaleArgument>();
  private readonly names = new Set<string>();
  private readonly copies = new Map<Stmt, CopyOfModule>();
  private readonly loops: Loop[] = [];
  private readonly waiting = new Waiting();

  constructor(
    private readonly f: FuncDecl,
    private readonly effects: ObjectEffects,
    private readonly staleArgumentsOf: (fn: string) => Iterable<StaleArgument>,
    private readonly onStaleCopy: (copy: CopyOfModule, write: WriteSeen) => void,
    private readonly onStaleCall: (
      call: Expr & { op: 'call' },
      argument: StaleArgument,
      object: Place,
    ) => void,
  ) {
    const start = new Map<CopyOfModule, Since>();
    f.params.forEach((p, i) => {
      if (p.mode === 'inout' || !isObject(p.type)) return;
      this.names.add(p.name);
      const objects = [{ root: i, steps: [] }];
      start.set({ statement: undefined, name: p.name, type: p.type, objects }, NOTHING_YET);
    });
    this.block(f.body as readonly Stmt[], start);
  }

  private block(body: readonly Stmt[], from: State | undefined): State | undefined {
    let state = from;
    for (const unit of unitsOf(body)) {
      if (state === undefined) return undefined;
      state = this.unit(unit, state);
    }
    return state;
  }

  private unit(unit: readonly Stmt[], from: State): State | undefined {
    const names = this.waiting.add(unit);
    let state: State | undefined = this.run(this.waiting.takeUnread(names, unit), from);
    for (const s of unit)
      if (state !== undefined && movedTempOf(s) === undefined) state = this.statement(s, state);
    for (const name of names) {
      const rest = this.waiting.take(name);
      if (state !== undefined) state = this.run(rest, state);
    }
    return state;
  }

  private run(statements: readonly Stmt[], from: State): State {
    return statements.reduce((state, s) => this.statement(s, state) ?? state, from);
  }

  private runWaiting(name: string, from: State): State {
    return this.run(this.waiting.take(name), from);
  }

  private statement(s: Stmt, from: State): State | undefined {
    switch (s.s) {
      case 'let':
      case 'var': {
        const value = s.s === 'let' ? s.expr : s.init;
        const state = value === undefined ? from : this.expression(value, from);
        return this.declare(s, s.name, value, state);
      }
      case 'assign': {
        const { root, steps, indexes } = chainOf(s.target);
        let state = from;
        for (const i of indexes) state = this.expression(i, state);
        state = this.expression(s.expr, state);
        if (steps.length === 0 && root.op === 'varref' && this.names.has(root.name)) {
          return this.declare(s, root.name, s.expr, state);
        }
        state = this.write(this.effects.writesTo(s.target, this.f), undefined, state);
        return this.replace(
          this.effects.replacements.madeBy(s),
          this.effects.movesBy(s, this.f),
          state,
          true,
        );
      }
      case 'assignOp': {
        const state = this.expression(s.expr, this.expression(s.target, from));
        return this.write(this.effects.writesTo(s.target, this.f), undefined, state);
      }
      case 'call':
        return this.expression(s.expr, from);
      case 'return':
        if (s.expr !== undefined) this.expression(s.expr, from);
        return undefined;
      case 'discard':
        return undefined;
      case 'break':
        this.loops.at(-1)?.breaks.push(from);
        return undefined;
      case 'continue':
        this.loops.at(-1)?.continues.push(from);
        return undefined;
      case 'if': {
        const ends: (State | undefined)[] = [];
        const branch = (k: number, test: State): void => {
          const arm = s.arms[k];
          if (arm === undefined) {
            ends.push(s.elseBody === undefined ? test : this.block(s.elseBody, test));
            return;
          }
          const next = this.expression(arm.cond, test);
          this.waiting.inEach([
            () => ends.push(this.block(arm.body, next)),
            () => branch(k + 1, next),
          ]);
        };
        branch(0, from);
        return join(ends);
      }
      case 'switch': {
        const test = this.expression(s.scrut, from);
        const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
        const breaks: State[] = [];
        const outer = this.loops.at(-1);
        this.loops.push({ breaks, continues: outer?.continues ?? [] });
        const ends: (State | undefined)[] = [];
        this.waiting.inEach(bodies.map((body) => () => ends.push(this.block(body, test))));
        this.loops.pop();
        return join([...ends, ...breaks]);
      }
      case 'for':
        return this.loop(s, from);
      default:
        return from;
    }
  }

  private loop(s: Stmt & { s: 'for' }, from: State): State | undefined {
    let head = this.statement(s.init, from);
    let out: State | undefined;
    let known = -1;
    for (let trip = 0; head !== undefined && (trip < 2 || movesIn(head) > known); trip++) {
      known = movesIn(head);
      const loop: Loop = { breaks: [], continues: [] };
      const test = this.expression(s.cond, head);
      this.loops.push(loop);
      const end = join([this.block(s.body, test), ...loop.continues]);
      this.loops.pop();
      out = join([out, test, ...loop.breaks]);
      head = join([head, end === undefined ? undefined : this.statement(s.update, end)]);
    }
    return out;
  }

  private declare(s: Stmt, name: string, value: Expr | undefined, from: State): State {
    const objects =
      value === undefined
        ? []
        : this.effects
            .objectsOf(value, this.f)
            .filter((o) => typeof o.root === 'string' || value.op === 'param');
    const state = new Map([...from].filter(([copy]) => copy.name !== name));
    if (!objects.some((o) => o.root !== NEW_OBJECT)) return state;
    this.names.add(name);
    const known = this.copies.get(s);
    const copy = known ?? { statement: s, name, type: value!.type, objects };
    this.copies.set(s, copy);
    const held = value?.op === 'varref' ? value.name : undefined;
    const moved = [...from].flatMap(([c, since]) => (c.name === held ? since.moved : []));
    return state.set(copy, { ...NOTHING_YET, moved });
  }

  private write(places: readonly Place[], by: string | undefined, from: State): State {
    const ofModule = places.filter((p) => typeof p.root === 'string');
    if (ofModule.length === 0) return from;
    const state = new Map(from);
    for (const [copy, { writes, gone, moved }] of from) {
      const reaching = ofModule.filter((place) => !gone.some((whole) => replaces(whole, place)));
      const elsewhere = ofModule.flatMap((place) => writesIntoMoved(moved, place));
      const all = [...reaching, ...elsewhere];
      state.set(copy, { writes: [...writes, ...all.map((p) => ({ place: p, by }))], gone, moved });
    }
    return state;
  }

  private replace(
    places: readonly Place[],
    moves: readonly Move[],
    from: State,
    wasTakenBefore = false,
  ): State {
    if (places.length === 0 && moves.length === 0) return from;
    return new Map(
      [...from].map(([copy, since]) => {
        const next = copy.objects.flatMap((object) =>
          movedOnward(object, since.moved, moves, !wasTakenBefore && isGone(object, since.gone)),
        );
        const kept = since.moved.filter(({ to }) => !isGone(to, places));
        const gone = [...since.gone, ...places];
        return [copy, { ...since, gone, moved: addMoves(kept, next) }];
      }),
    );
  }

  private expression(e: Expr, from: State): State {
    let state = runsFirst(e).reduce((before, name) => this.runWaiting(name, before), from);
    const chain = chainOf(e);
    if (chain.root.op === 'varref') state = this.runWaiting(chain.root.name, state);
    if (chain.root !== e) {
      if (chain.root.op !== 'varref' && chain.root.op !== 'param') {
        state = this.expression(chain.root, state);
      }
      for (const i of chain.indexes) state = this.expression(i, state);
    }
    if (chain.root.op === 'varref' || chain.root.op === 'param') {
      if (!isPresenceTest(e)) this.readOf(chain.root.name, chain.steps, state);
      return state;
    }
    if (chain.root !== e) return state;
    switch (e.op) {
      case 'binop':
      case 'compare':
        return this.expression(e.b, this.expression(e.a, state));
      case 'unop':
        return this.expression(e.a, state);
      case 'construct':
        for (const a of e.args) state = this.expression(a, state);
        return state;
      case 'select':
        return this.oneOf([e.ifTrue, e.ifFalse], this.expression(e.cond, state));
      case 'logical': {
        const left = this.expression(e.a, state);
        const ends = [left];
        this.waiting.inEach([() => {}, () => ends.push(this.expression(e.b, left))]);
        return join(ends)!;
      }
      case 'matchExpr':
        return this.oneOf(
          [...e.cases.map(([, v]) => v), e.default],
          this.expression(e.scrutinee, state),
        );
      case 'call':
        for (const a of e.args) state = this.beforeCall(a, state);
        e.args.forEach((_, i) => this.readByCallee(e, i, state));
        this.callWith(e);
        return this.replace(
          this.effects.replacements.madeByCall(e),
          this.effects.movesOf(e, this.f),
          this.write(this.effects.writesOf(e, this.f), e.fn, state),
        );
      default:
        return state;
    }
  }

  private oneOf(arms: readonly Expr[], from: State): State {
    const ends: State[] = [];
    this.waiting.inEach(arms.map((arm) => () => ends.push(this.expression(arm, from))));
    return join(ends)!;
  }

  private beforeCall(argument: Expr, from: State): State {
    const { root, indexes } = chainOf(argument);
    const isHanded = isObject(argument.type) && (root.op === 'varref' || root.op === 'param');
    if (!isHanded) return this.expression(argument, from);
    const start = root.op === 'varref' ? this.runWaiting(root.name, from) : from;
    return indexes.reduce((state, at) => this.expression(at, state), start);
  }

  private readByCallee(call: Expr & { op: 'call' }, i: number, state: State): void {
    const argument = call.args[i]!;
    const { root, steps } = chainOf(argument);
    if (!isObject(argument.type) || (root.op !== 'varref' && root.op !== 'param')) return;
    for (const read of this.effects.parameterReads.of(call, i)) {
      this.readOf(root.name, [...steps, ...read], state);
    }
  }

  private readOf(name: string, steps: Place['steps'], state: State): void {
    for (const [copy, { writes }] of state) {
      if (copy.name === name) for (const write of writes) this.staleRead(copy, write, steps);
    }
  }

  private staleRead(copy: CopyOfModule, write: WriteSeen, steps: Place['steps']): void {
    for (const object of copy.objects) {
      if (typeof object.root === 'number') {
        const inside = within(object, steps);
        this.noteArgument({ param: object.root, write, steps: inside.steps });
        continue;
      }
      const inside = stepsInside(object, write.place);
      if (inside !== undefined && stepsMeet(inside, steps)) this.onStaleCopy(copy, write);
    }
  }

  private noteArgument({ param, write, steps }: StaleArgument): void {
    const key = JSON.stringify([param, placeKey(write.place), ...steps]);
    if (!this.arguments.has(key)) this.arguments.set(key, { param, write, steps });
  }

  private callWith(call: Expr & { op: 'call' }): void {
    for (const stale of this.staleArgumentsOf(call.fn)) {
      const argument = call.args[stale.param];
      if (argument === undefined) continue;
      for (const object of this.effects.objectsOf(argument, this.f)) {
        if (typeof object.root === 'number') {
          const { steps } = within(object, stale.steps);
          this.noteArgument({ param: object.root, write: stale.write, steps });
          continue;
        }
        const inside = stepsInside(object, stale.write.place);
        if (inside !== undefined && stepsMeet(inside, stale.steps)) {
          this.onStaleCall(call, stale, object);
        }
      }
    }
  }
}
