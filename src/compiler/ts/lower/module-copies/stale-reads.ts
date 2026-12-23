import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { ObjectEffects } from './effects.js';
import {
  chainOf,
  isObject,
  NEW_OBJECT,
  placeKey,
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

type State = ReadonlyMap<string, readonly WriteSeen[]>;

interface Loop {
  readonly breaks: State[];
  readonly continues: State[];
}

const isPlace = (e: Expr): boolean => {
  const { op } = chainOf(e).root;
  return op === 'varref' || op === 'param' || op === 'constref' || op === 'externref';
};

function join(states: readonly (State | undefined)[]): State | undefined {
  const live = states.filter((s): s is State => s !== undefined);
  if (live.length === 0) return undefined;
  const out = new Map<string, readonly WriteSeen[]>();
  for (const state of live) {
    for (const [name, writes] of state) {
      const known = new Map((out.get(name) ?? []).map((w) => [placeKey(w.place), w]));
      for (const w of writes) if (!known.has(placeKey(w.place))) known.set(placeKey(w.place), w);
      out.set(name, [...known.values()]);
    }
  }
  return out;
}

export class StaleReads {
  readonly arguments = new Map<string, StaleArgument>();
  private readonly copies = new Map<string, CopyOfModule>();
  private readonly loops: Loop[] = [];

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
    const start = new Map<string, readonly WriteSeen[]>();
    f.params.forEach((p, i) => {
      if (p.mode === 'inout' || !isObject(p.type)) return;
      this.copies.set(p.name, {
        statement: undefined,
        name: p.name,
        type: p.type,
        objects: [{ root: i, steps: [] }],
      });
      start.set(p.name, []);
    });
    this.block(f.body as readonly Stmt[], start);
  }

  private block(body: readonly Stmt[], from: State | undefined): State | undefined {
    let state = from;
    for (const s of body) {
      if (state === undefined) return undefined;
      state = this.statement(s, state);
    }
    return state;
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
        if (steps.length === 0 && root.op === 'varref' && this.copies.has(root.name)) {
          return this.declare(s, root.name, s.expr, state);
        }
        return this.write(this.effects.writesTo(s.target, this.f), undefined, state);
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
        let test = from;
        const ends: (State | undefined)[] = [];
        for (const arm of s.arms) {
          test = this.expression(arm.cond, test);
          ends.push(this.block(arm.body, test));
        }
        ends.push(s.elseBody === undefined ? test : this.block(s.elseBody, test));
        return join(ends);
      }
      case 'switch': {
        const test = this.expression(s.scrut, from);
        const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
        const breaks: State[] = [];
        const outer = this.loops.at(-1);
        this.loops.push({ breaks, continues: outer?.continues ?? [] });
        const ends = bodies.map((body) => this.block(body, test));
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
    for (let trip = 0; trip < 2 && head !== undefined; trip++) {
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
      value === undefined || isPlace(value)
        ? []
        : this.effects.objectsOf(value, this.f).filter((o) => typeof o.root === 'string');
    const namesModule = objects.some((o) => o.root !== NEW_OBJECT);
    const state = new Map(from);
    state.delete(name);
    this.copies.delete(name);
    if (namesModule) {
      this.copies.set(name, { statement: s, name, type: value!.type, objects });
      state.set(name, []);
    }
    return state;
  }

  private write(places: readonly Place[], by: string | undefined, from: State): State {
    const ofModule = places.filter((p) => typeof p.root === 'string');
    if (ofModule.length === 0) return from;
    const state = new Map(from);
    for (const [name, seen] of from) {
      state.set(name, [...seen, ...ofModule.map((place) => ({ place, by }))]);
    }
    return state;
  }

  private expression(e: Expr, from: State): State {
    let state = from;
    const chain = chainOf(e);
    if (chain.root !== e) {
      if (chain.root.op !== 'varref' && chain.root.op !== 'param') {
        state = this.expression(chain.root, state);
      }
      for (const i of chain.indexes) state = this.expression(i, state);
    }
    if (chain.root.op === 'varref' || chain.root.op === 'param') {
      this.readOf(chain.root.name, chain.steps, state);
      return state;
    }
    if (chain.root !== e) return state;
    switch (e.op) {
      case 'binop':
      case 'compare':
      case 'logical':
        return this.expression(e.b, this.expression(e.a, state));
      case 'unop':
        return this.expression(e.a, state);
      case 'construct':
        for (const a of e.args) state = this.expression(a, state);
        return state;
      case 'select':
        for (const a of [e.cond, e.ifTrue, e.ifFalse]) state = this.expression(a, state);
        return state;
      case 'matchExpr':
        for (const a of [e.scrutinee, ...e.cases.map(([, v]) => v), e.default]) {
          state = this.expression(a, state);
        }
        return state;
      case 'call':
        for (const a of e.args) state = this.expression(a, state);
        this.callWith(e);
        return this.write(this.effects.writesOf(e, this.f), e.fn, state);
      default:
        return state;
    }
  }

  private readOf(name: string, steps: Place['steps'], state: State): void {
    const copy = this.copies.get(name);
    if (copy === undefined) return;
    for (const write of state.get(name) ?? []) {
      for (const object of copy.objects) {
        if (typeof object.root === 'number') {
          this.noteArgument({ param: object.root, write, steps });
          continue;
        }
        const inside = stepsInside(object, write.place);
        if (inside !== undefined && stepsMeet(inside, steps)) this.onStaleCopy(copy, write);
      }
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
