import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { isCopy } from '../../copied-value.js';
import { isOptional } from '../../optional.js';
import { unitsOf } from '../../sequence/waiting.js';
import { ParameterReads } from './parameter-reads.js';
import {
  addPlaces,
  chainOf,
  isObject,
  NEW_OBJECT,
  placeKey,
  replaces,
  within,
  type Place,
} from './place.js';
import {
  isGone,
  Moves,
  placesMeet,
  movesInto,
  placesAfter,
  writesIntoMoved,
  type Move,
} from './moves.js';
import { Replacements } from './replacements.js';

type Places = Map<string, Place>;

const ANOTHER: Place[] = [{ root: NEW_OBJECT, steps: [] }];

export class ObjectEffects {
  private readonly given = new Map<string, Places>();
  private readonly written = new Map<string, Places>();
  private readonly held = new Map<string, Map<string, Places>>();
  readonly byName: ReadonlyMap<string, FuncDecl>;
  readonly parameterReads: ParameterReads;
  readonly replacements: Replacements;
  private readonly moves: Moves;
  private readonly lists = new Map<FuncDecl, Map<string, readonly Expr[]>>();

  constructor(
    funcs: readonly FuncDecl[],
    private readonly variables: ReadonlySet<string>,
  ) {
    this.byName = new Map(funcs.map((f) => [f.name, f]));
    for (const f of funcs) {
      this.given.set(f.name, new Map());
      this.written.set(f.name, new Map());
      this.held.set(f.name, new Map());
      this.lists.set(f, new Map());
    }
    this.parameterReads = new ParameterReads(funcs, this.byName);
    this.replacements = new Replacements(funcs, variables);
    this.moves = new Moves(funcs);
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of funcs) if (this.read(f)) grew = true;
    }
  }

  writesOf(call: Expr & { op: 'call' }, f: FuncDecl): Place[] {
    return this.through(this.written.get(call.fn), call, f).filter((p) => p.root !== NEW_OBJECT);
  }

  movesOf(call: Expr & { op: 'call' }, f: FuncDecl): Move[] {
    return this.moves.of(call.fn).flatMap(({ from, to }) => {
      const at = (place: Place): Place[] =>
        this.through(new Map([[placeKey(place), place]]), call, f);
      return at(from).flatMap((source) => at(to).map((into) => ({ from: source, to: into })));
    });
  }

  movesBy(s: Stmt & { s: 'assign' }, f: FuncDecl): Move[] {
    if (!isObject(s.target.type)) return [];
    const { root, steps } = chainOf(s.expr);
    const list = root.op === 'varref' ? this.lists.get(f)?.get(root.name) : undefined;
    const [at, ...inside] = steps;
    const objects =
      list === undefined
        ? this.objectsOf(s.expr, f)
        : list
            .filter((_, i) => at === undefined || at === i)
            .flatMap((element) => this.objectsOf(element, f))
            .map((object) => within(object, inside));
    return movesInto(this.writesTo(s.target, f), objects);
  }

  objectsOf(e: Expr, f: FuncDecl): Place[] {
    if (!isObject(e.type)) return [];
    if (isCopy(e)) return ANOTHER;
    const { root, steps } = chainOf(e);
    return this.rootsOf(root, f).map((place) => within(place, steps));
  }

  private rootsOf(root: Expr, f: FuncDecl): Place[] {
    if (isCopy(root)) return ANOTHER;
    switch (root.op) {
      case 'param':
      case 'varref': {
        const param = f.params.findIndex((p) => p.name === root.name);
        if (param >= 0) return [{ root: param, steps: [] }];
        const local = this.held.get(f.name)!.get(root.name);
        if (local !== undefined) return [...local.values()];
        return this.variables.has(root.name) ? [{ root: root.name, steps: [] }] : ANOTHER;
      }
      case 'call':
        return this.given.has(root.fn) ? this.through(this.given.get(root.fn), root, f) : ANOTHER;
      case 'select':
        return [...this.objectsOf(root.ifTrue, f), ...this.objectsOf(root.ifFalse, f)];
      case 'matchExpr':
        return [...root.cases.map(([, v]) => v), root.default].flatMap((v) => this.objectsOf(v, f));
      case 'construct':
        return isOptional(root.type) ? this.objectsOf(root.args[0]!, f) : ANOTHER;
      default:
        return ANOTHER;
    }
  }

  private through(places: Places | undefined, call: Expr & { op: 'call' }, f: FuncDecl): Place[] {
    return [...(places?.values() ?? [])].flatMap((place) => {
      if (typeof place.root === 'string') return [place];
      const argument = call.args[place.root];
      return argument === undefined
        ? []
        : this.objectsOf(argument, f).map((object) => within(object, place.steps));
    });
  }

  private read(f: FuncDecl): boolean {
    let grew = false;
    const gone: Place[] = [];
    const write = (places: readonly Place[]): void => {
      const reaching = places.filter((p) => !gone.some((whole) => replaces(whole, p)));
      const elsewhere = places.flatMap((p) => writesIntoMoved(this.moves.of(f.name), p));
      if (addPlaces(this.written.get(f.name)!, [...reaching, ...elsewhere])) grew = true;
    };
    const arrived: Place[] = [];
    const goneAtList = new Map<string, readonly Place[]>();
    const steps = new Set<unknown>();
    let loops = 0;
    const move = (
      step: unknown,
      moves: readonly Move[],
      goneThen: readonly Place[] = gone,
    ): void => {
      const ofBefore = moves.filter(
        ({ from }) => !isGone(from, goneThen) || arrived.some((to) => placesMeet(to, from)),
      );
      arrived.push(...ofBefore.map(({ to }) => to));
      if (ofBefore.length > 0) steps.add(step);
      const isRepeated = steps.size > 1 || loops > 0;
      if (this.moves.note(f.name, ofBefore, isRepeated)) grew = true;
    };
    const locals = this.held.get(f.name)!;
    const hold = (name: string, value: Expr): void => {
      if (!isObject(value.type)) return;
      const places = locals.get(name) ?? new Map<string, Place>();
      if (!locals.has(name)) locals.set(name, places);
      if (addPlaces(places, this.objectsOf(value, f))) grew = true;
    };
    const visit = (s: Stmt): void => {
      if (s.s === 'for') loops++;
      if (s.s === 'let') {
        hold(s.name, s.expr);
        if (s.expr.op === 'construct' && s.expr.type.kind === 'array') {
          this.lists.get(f)!.set(s.name, s.expr.args);
          goneAtList.set(s.name, [...gone]);
        }
      }
      if (s.s === 'var') {
        if (s.init !== undefined) hold(s.name, s.init);
        else if (!locals.has(s.name)) locals.set(s.name, new Map([[NEW_OBJECT, ANOTHER[0]!]]));
      }
      if (s.s === 'return' && s.expr !== undefined) {
        const given = this.objectsOf(s.expr, f);
        const moved = given.flatMap((p) => placesAfter(p, this.moves.of(f.name)));
        if (addPlaces(this.given.get(f.name)!, [...given, ...moved])) grew = true;
      }
      if (s.s === 'assign' || s.s === 'assignOp') {
        const { root, steps } = chainOf(s.target);
        if (steps.length === 0 && root.op === 'varref' && locals.has(root.name)) {
          hold(root.name, s.expr);
        }
        write(this.writesTo(s.target, f));
        if (s.s === 'assign') {
          const { root } = chainOf(s.expr);
          const list = root.op === 'varref' ? goneAtList.get(root.name) : undefined;
          move(list ?? s, this.movesBy(s, f), list);
        }
      }
      eachStmtExpr(
        s,
        (e) =>
          eachExpr(e, (x) => {
            if (x.op !== 'call') return;
            write(this.writesOf(x, f));
            move(x, this.movesOf(x, f));
          }),
        visit,
      );
      if (s.s === 'for') loops--;
    };
    for (const unit of unitsOf(f.body)) {
      unit.forEach(visit);
      gone.push(...unit.flatMap((s) => this.replacements.madeBy(s)));
    }
    return grew;
  }

  writesTo(target: Expr, f: FuncDecl): Place[] {
    const { root, steps } = chainOf(target);
    if (root.op !== 'varref' && root.op !== 'param') return [];
    const param = f.params.findIndex((p) => p.name === root.name);
    if (param >= 0) {
      return f.params[param]!.mode === 'inout' ? [{ root: param, steps }] : [];
    }
    if (this.held.get(f.name)!.has(root.name) || !this.variables.has(root.name)) return [];
    return [within({ root: root.name, steps: [] }, steps)];
  }
}
