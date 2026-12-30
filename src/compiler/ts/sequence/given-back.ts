import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { isCopy } from '../copied-value.js';
import {
  armsOf,
  partIn,
  pathAtCall,
  pathText,
  stepOutOf,
  type GivenPath,
  type GivenStep,
} from './given-steps.js';
import {
  isBuiltAround,
  isBuiltUnion,
  isConstant,
  objectsBuiltIn,
  objectSlotsOf,
  valuesOfTemp,
} from './union-slots.js';
import { isPlace, type Call, type Fn } from './writes.js';

type Functions = ReadonlyMap<string, FuncDecl>;

type ModuleName = Extract<Expr, { op: 'varref' }>;

interface PartGiven {
  readonly root: number | ModuleName;
  readonly path: GivenPath;
  readonly isBuiltInto: boolean;
}

type GivenBack = ReadonlyMap<string, PartGiven | undefined>;

const LONGEST_PATH = 8;
const OTHER = 'other';
const NOTHING_KNOWN: GivenBack = new Map([[OTHER, undefined]]);

const partKey = (g: PartGiven | undefined): string =>
  g === undefined
    ? OTHER
    : `${g.isBuiltInto ? 'in' : 'is'} ` +
      (typeof g.root === 'number' ? String(g.root) : `%${g.root.name}`) +
      pathText(g.path);

const argumentOf = (call: Call, { root }: PartGiven): Expr =>
  typeof root === 'number' ? call.args[root]! : root;

function pathThrough(g: PartGiven, path: GivenPath, call: Call, byName: Functions): GivenPath {
  const inside = pathAtCall(g.path, call.args, byName.get(call.fn));
  return g.isBuiltInto ? inside : [...inside, ...path];
}

function eachStmt(body: readonly Stmt[], visit: (s: Stmt) => void): void {
  for (const s of body) {
    visit(s);
    eachStmtExpr(
      s,
      () => undefined,
      (inner) => eachStmt([inner], visit),
    );
  }
}

interface Sources {
  readonly returned: readonly Expr[];
  readonly values: ReadonlyMap<string, readonly Expr[]>;
  readonly locals: ReadonlySet<string>;
  readonly changed: ReadonlySet<string>;
}

function sourcesOf(callee: FuncDecl): Sources {
  const returned: Expr[] = [];
  const values = new Map<string, Expr[]>();
  const changed = new Set<string>();
  const locals = new Set(callee.params.map((p) => p.name));
  const add = (name: string, value: Expr): void => {
    const known = values.get(name);
    if (known === undefined) values.set(name, [value]);
    else known.push(value);
  };
  eachStmt(callee.body, (s) => {
    if (s.s === 'var' || s.s === 'let') locals.add(s.name);
    if ((s.s === 'assign' || s.s === 'assignOp') && 'name' in s.target) changed.add(s.target.name);
    if (s.s === 'return' && s.expr !== undefined) returned.push(s.expr);
    else if (s.s === 'var' && s.init !== undefined) add(s.name, s.init);
    else if (s.s === 'let') add(s.name, s.expr);
    else if (s.s === 'assign' && (s.target.op === 'varref' || s.target.op === 'param'))
      add(s.target.name, s.expr);
  });
  return { returned, values, locals, changed };
}

class GivenBackTable {
  private readonly known = new Map<string, GivenBack>();
  private readonly sources = new Map<string, Sources>();

  constructor(private readonly byName: Functions) {}

  private reachedFrom(name: string): readonly FuncDecl[] {
    const reached = new Map<string, FuncDecl>();
    const waiting = [name];
    for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
      const f = this.byName.get(at);
      if (f === undefined || reached.has(at) || this.known.has(at)) continue;
      reached.set(at, f);
      const sources = sourcesOf(f);
      this.sources.set(at, sources);
      const see = (e: Expr): void => {
        if (e.op === 'call') {
          waiting.push(e.fn);
          e.args.forEach(see);
        } else if (e.op === 'member' || e.op === 'index') see(e.base);
        else if (e.op === 'select' || e.op === 'matchExpr') armsOf(e).forEach(see);
        else if (e.op === 'construct') e.args.forEach(see);
      };
      for (const e of [...sources.returned, ...[...sources.values.values()].flat()]) see(e);
    }
    return [...reached.values()];
  }

  private partsOf(f: FuncDecl): GivenBack {
    const { returned, values, locals, changed } = this.sources.get(f.name)!;
    const out = new Map<string, PartGiven | undefined>();
    const seen = new Set<string>();
    const add = (g: PartGiven): void => void out.set(partKey(g), g);
    const follow = (e: Expr, path: GivenPath, isBuiltInto: boolean): void => {
      if (isCopy(e)) out.set(OTHER, undefined);
      else if (path.length > LONGEST_PATH) follow(e, path.slice(0, LONGEST_PATH), true);
      else if (e.op === 'member') follow(e.base, [e, ...path], isBuiltInto);
      else if (e.op === 'index') follow(e.base, [stepOutOf(e, f, changed), ...path], isBuiltInto);
      else if (e.op === 'select' || e.op === 'matchExpr')
        for (const arm of armsOf(e)) follow(arm, path, isBuiltInto);
      else if (isBuiltAround(e)) {
        const { objects, isWhole } = objectsBuiltIn(e, path);
        for (const o of objects) follow(o.object, o.path, isBuiltInto || isWhole);
        if (objects.length === 0) out.set(OTHER, undefined);
      } else if (e.op === 'param' || e.op === 'varref') {
        const place = `${isBuiltInto ? 'in ' : ''}${e.name}${pathText(path)}`;
        if (seen.has(place)) return;
        seen.add(place);
        const param = f.params.findIndex((p) => p.name === e.name);
        const from = values.get(e.name) ?? [];
        if (e.op === 'varref' && !locals.has(e.name)) {
          add({ root: e, path, isBuiltInto });
          return;
        }
        if (param >= 0) add({ root: param, path, isBuiltInto });
        else if (from.length === 0) out.set(OTHER, undefined);
        for (const value of from) follow(value, path, isBuiltInto);
      } else if (e.op === 'call' && this.byName.has(e.fn)) {
        for (const g of (this.known.get(e.fn) ?? new Map()).values()) {
          if (g === undefined) out.set(OTHER, undefined);
          else {
            const inside = pathThrough(g, path, e, this.byName).map((s) =>
              stepOutOf(s, f, changed),
            );
            follow(argumentOf(e, g), inside, isBuiltInto || g.isBuiltInto);
          }
        }
      } else out.set(OTHER, undefined);
    };
    for (const e of returned) follow(e, [], false);
    return out;
  }

  namesIn(f: FuncDecl): ReadonlySet<string> {
    const sources = this.sources.get(f.name) ?? sourcesOf(f);
    this.sources.set(f.name, sources);
    return sources.locals;
  }

  of(call: Call): GivenBack {
    const reached = this.reachedFrom(call.fn);
    for (let grew = reached.length > 0; grew;) {
      grew = false;
      for (const f of reached) {
        const parts = this.partsOf(f);
        grew ||= parts.size !== this.known.get(f.name)?.size;
        this.known.set(f.name, parts);
      }
    }
    return this.known.get(call.fn) ?? NOTHING_KNOWN;
  }
}

const tables = new WeakMap<Functions, GivenBackTable>();

function tableOf(fn: Fn): GivenBackTable {
  const table = tables.get(fn.byName) ?? new GivenBackTable(fn.byName);
  tables.set(fn.byName, table);
  return table;
}

const hidesRoot = (g: PartGiven | undefined, table: GivenBackTable, fn: Fn): boolean =>
  typeof g?.root === 'object' && table.namesIn(fn.self).has(g.root.name);

function givenBy(call: Call, fn: Fn): GivenBack {
  const table = tableOf(fn);
  const given = table.of(call);
  const isHidden = (g: PartGiven | undefined): boolean => hidesRoot(g, table, fn);
  return [...given.values()].some(isHidden)
    ? new Map([...given, [OTHER, undefined] as const].filter(([, g]) => !isHidden(g)))
    : given;
}

interface Reached {
  readonly place: Expr;
  readonly isHidden: boolean;
}

type Visited = Map<Expr, Set<string>>;

function isVisited(e: Expr, path: GivenPath, visited: Visited): boolean {
  const key = pathText(path);
  const paths = visited.get(e) ?? new Set();
  if (paths.has(key)) return true;
  visited.set(e, paths.add(key));
  return false;
}

function reachedBy(e: Expr, path: GivenPath, fn: Fn, visited: Visited): readonly Reached[] {
  if (isCopy(e) || isVisited(e, path, visited)) return [];
  if (isPlace(e)) {
    const values = valuesOfTemp(e, fn);
    if (values !== undefined) return values.flatMap((v) => reachedBy(v, path, fn, visited));
    return [{ place: partIn(e, path), isHidden: false }];
  }
  if (e.op === 'member' || e.op === 'index') return reachedBy(e.base, [e, ...path], fn, visited);
  if (e.op === 'select' || e.op === 'matchExpr')
    return armsOf(e).flatMap((arm) => reachedBy(arm, path, fn, visited));
  if (isBuiltAround(e))
    return objectsBuiltIn(e, path).objects.flatMap((o) => reachedBy(o.object, o.path, fn, visited));
  if (e.op !== 'call') return [];
  const table = tableOf(fn);
  return [...table.of(e).values()].flatMap((g) => {
    if (g === undefined) return [];
    const inside = pathThrough(g, path, e, fn.byName);
    if (typeof g.root === 'object' && hidesRoot(g, table, fn))
      return [{ place: partIn(g.root, inside), isHidden: true }];
    return reachedBy(argumentOf(e, g), inside, fn, visited);
  });
}

const placesOf = (e: Expr, fn: Fn, hidden: boolean): readonly Expr[] =>
  reachedBy(e, [], fn, new Map()).flatMap(({ place, isHidden }) =>
    isHidden === hidden ? [place] : [],
  );

export const objectsGivenBy = (e: Expr, fn: Fn): readonly Expr[] => placesOf(e, fn, false);

export const hiddenPlacesGivenBy = (e: Expr, fn: Fn): readonly Expr[] => placesOf(e, fn, true);

export interface OnePlace {
  readonly place: Expr;
  readonly runOn: (object: Expr, run: (call: Expr) => void) => Expr;
}

type IsKnown = (step: GivenStep) => boolean;

function onePlaceInSlots(
  union: Extract<Expr, { op: 'construct' }>,
  fn: Fn,
  isKnown: IsKnown,
): OnePlace | undefined {
  const [slot, ...others] = objectSlotsOf(union).filter((s) => !isConstant(s));
  if (slot === undefined || others.length > 0) return undefined;
  if (!union.args.every((arg) => arg === slot || isConstant(arg))) return undefined;
  const inner = onePlaceGivenBy(slot, fn, isKnown);
  return (
    inner && {
      place: inner.place,
      runOn: (object, run) => {
        const held = inner.runOn(object, run);
        return { ...union, args: union.args.map((arg) => (arg === slot ? held : arg)) };
      },
    }
  );
}

export function onePlaceGivenBy(e: Expr, fn: Fn, isKnown: IsKnown): OnePlace | undefined {
  if (isCopy(e)) return undefined;
  if (isPlace(e))
    return valuesOfTemp(e, fn) === undefined ? { place: e, runOn: (object) => object } : undefined;
  if (isBuiltUnion(e)) return onePlaceInSlots(e, fn, isKnown);
  if (e.op === 'member' || (e.op === 'index' && isKnown(e))) {
    const base = onePlaceGivenBy(e.base, fn, isKnown);
    return base && { ...base, runOn: (object, run) => ({ ...e, base: base.runOn(object, run) }) };
  }
  if (e.op !== 'call') return undefined;
  const given = [...givenBy(e, fn).values()];
  const [only] = given;
  if (only === undefined || only.isBuiltInto || given.length > 1) return undefined;
  const path = pathThrough(only, [], e, fn.byName);
  if (!path.every(isKnown)) return undefined;
  const inner = onePlaceGivenBy(argumentOf(e, only), fn, isKnown);
  return (
    inner && {
      place: inner.place,
      runOn: (object, run) => {
        const at = inner.runOn(object, run);
        run({ ...e, args: e.args.map((a, i) => (i === only.root ? at : a)) });
        return partIn(at, path);
      },
    }
  );
}
