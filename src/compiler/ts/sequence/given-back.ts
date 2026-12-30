import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { isCopy } from '../copied-value.js';
import {
  isBuiltAround,
  isBuiltUnion,
  isConstant,
  objectsBuiltIn,
  objectSlotsOf,
  valuesOfTemp,
} from './union-slots.js';
import { hasWrite, isPlace, type Call, type Fn } from './writes.js';

type Member = Extract<Expr, { op: 'member' }>;
type Functions = ReadonlyMap<string, FuncDecl>;

type ModuleName = Extract<Expr, { op: 'varref' }>;

interface PartGiven {
  readonly root: number | ModuleName;
  readonly path: readonly Member[];
  readonly isBuiltInto: boolean;
}

type GivenBack = ReadonlyMap<string, PartGiven | undefined>;

const LONGEST_PATH = 4;
const OTHER = 'other';
const NOTHING_KNOWN: GivenBack = new Map([[OTHER, undefined]]);

const partKey = (g: PartGiven | undefined): string =>
  g === undefined
    ? OTHER
    : [
        g.isBuiltInto ? 'in' : 'is',
        typeof g.root === 'number' ? g.root : `%${g.root.name}`,
        ...g.path.map((m) => m.field),
      ].join('.');

const argumentOf = (call: Call, { root }: PartGiven): Expr =>
  typeof root === 'number' ? call.args[root]! : root;

const partIn = (object: Expr, path: readonly Member[]): Expr =>
  path.reduce<Expr>((base, m) => ({ ...m, base }), object);

const pathThrough = (g: PartGiven, path: readonly Member[]): readonly Member[] =>
  g.isBuiltInto ? g.path : [...g.path, ...path];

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
}

function sourcesOf(callee: FuncDecl): Sources {
  const returned: Expr[] = [];
  const values = new Map<string, Expr[]>();
  const locals = new Set(callee.params.map((p) => p.name));
  const add = (name: string, value: Expr): void => {
    const known = values.get(name);
    if (known === undefined) values.set(name, [value]);
    else known.push(value);
  };
  eachStmt(callee.body, (s) => {
    if (s.s === 'var' || s.s === 'let') locals.add(s.name);
    if (s.s === 'return' && s.expr !== undefined) returned.push(s.expr);
    else if (s.s === 'var' && s.init !== undefined) add(s.name, s.init);
    else if (s.s === 'let') add(s.name, s.expr);
    else if (s.s === 'assign' && (s.target.op === 'varref' || s.target.op === 'param'))
      add(s.target.name, s.expr);
  });
  return { returned, values, locals };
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
        } else if (e.op === 'member') see(e.base);
        else if (e.op === 'select') [e.ifTrue, e.ifFalse].forEach(see);
        else if (e.op === 'construct') e.args.forEach(see);
      };
      for (const e of [...sources.returned, ...[...sources.values.values()].flat()]) see(e);
    }
    return [...reached.values()];
  }

  private partsOf(f: FuncDecl): GivenBack {
    const { returned, values, locals } = this.sources.get(f.name)!;
    const out = new Map<string, PartGiven | undefined>();
    const seen = new Set<string>();
    const add = (g: PartGiven): void => void out.set(partKey(g), g);
    const follow = (e: Expr, path: readonly Member[], isBuiltInto: boolean): void => {
      if (isCopy(e) || path.length > LONGEST_PATH) out.set(OTHER, undefined);
      else if (e.op === 'member') follow(e.base, [e, ...path], isBuiltInto);
      else if (e.op === 'select') {
        follow(e.ifTrue, path, isBuiltInto);
        follow(e.ifFalse, path, isBuiltInto);
      } else if (isBuiltAround(e)) {
        const { objects, isWhole } = objectsBuiltIn(e, path);
        for (const o of objects) follow(o.object, o.path, isBuiltInto || isWhole);
        if (objects.length === 0) out.set(OTHER, undefined);
      } else if (e.op === 'param' || e.op === 'varref') {
        const place = `${isBuiltInto ? 'in ' : ''}${e.name}${path.map((m) => `.${m.field}`).join('')}`;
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
          else follow(argumentOf(e, g), pathThrough(g, path), isBuiltInto || g.isBuiltInto);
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

function isVisited(e: Expr, path: readonly Member[], visited: Visited): boolean {
  const key = path.map((m) => m.field).join('.');
  const paths = visited.get(e) ?? new Set();
  if (paths.has(key)) return true;
  visited.set(e, paths.add(key));
  return false;
}

function reachedBy(e: Expr, path: readonly Member[], fn: Fn, visited: Visited): readonly Reached[] {
  if (isCopy(e) || isVisited(e, path, visited)) return [];
  if (isPlace(e)) {
    const values = valuesOfTemp(e, fn);
    if (values !== undefined) return values.flatMap((v) => reachedBy(v, path, fn, visited));
    return [{ place: partIn(e, path), isHidden: false }];
  }
  if (e.op === 'member') return reachedBy(e.base, [e, ...path], fn, visited);
  if (e.op === 'select')
    return [e.ifTrue, e.ifFalse].flatMap((arm) => reachedBy(arm, path, fn, visited));
  if (isBuiltAround(e))
    return objectsBuiltIn(e, path).objects.flatMap((o) => reachedBy(o.object, o.path, fn, visited));
  if (e.op !== 'call') return [];
  const table = tableOf(fn);
  return [...table.of(e).values()].flatMap((g) => {
    if (g === undefined) return [];
    const inside = pathThrough(g, path);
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

interface Step {
  readonly object: Expr;
  readonly call: Call;
}

export interface OnePlace {
  readonly place: Expr;
  readonly given: Expr;
  readonly steps: readonly Step[];
  readonly runOn: (object: Expr, run: (call: Expr) => void) => Expr;
}

function onePlaceInSlots(union: Extract<Expr, { op: 'construct' }>, fn: Fn): OnePlace | undefined {
  const [slot, ...others] = objectSlotsOf(union).filter((s) => !isConstant(s));
  if (slot === undefined || others.length > 0) return undefined;
  if (!union.args.every((arg) => arg === slot || isConstant(arg))) return undefined;
  const inner = onePlaceGivenBy(slot, fn);
  return (
    inner && {
      ...inner,
      runOn: (object, run) => {
        const held = inner.runOn(object, run);
        return { ...union, args: union.args.map((arg) => (arg === slot ? held : arg)) };
      },
    }
  );
}

function stepAfterReading(
  call: Call,
  root: PartGiven['root'],
  object: Expr,
  fn: Fn,
): readonly Step[] {
  if (typeof root !== 'number') return [];
  const args = call.args.map((arg, i) => {
    if (i === root) return object;
    if (i > root || !hasWrite(arg, fn)) return arg;
    return onePlaceGivenBy(arg, fn)?.given ?? { op: 'lit' as const, type: arg.type, value: 0 };
  });
  return [{ object, call: { ...call, args } }];
}

export function onePlaceGivenBy(e: Expr, fn: Fn): OnePlace | undefined {
  if (isCopy(e)) return undefined;
  if (isPlace(e))
    return valuesOfTemp(e, fn) === undefined
      ? { place: e, given: e, steps: [], runOn: (object) => object }
      : undefined;
  if (isBuiltUnion(e)) return onePlaceInSlots(e, fn);
  if (e.op === 'member') {
    const base = onePlaceGivenBy(e.base, fn);
    return (
      base && {
        ...base,
        given: { ...e, base: base.given },
        runOn: (object, run) => ({ ...e, base: base.runOn(object, run) }),
      }
    );
  }
  if (e.op !== 'call') return undefined;
  const given = [...givenBy(e, fn).values()];
  const [only] = given;
  if (only === undefined || only.isBuiltInto || given.length > 1) return undefined;
  const inner = onePlaceGivenBy(argumentOf(e, only), fn);
  return (
    inner && {
      place: inner.place,
      given: partIn(inner.given, only.path),
      steps: [...inner.steps, ...stepAfterReading(e, only.root, inner.given, fn)],
      runOn: (object, run) => {
        const at = inner.runOn(object, run);
        run({ ...e, args: e.args.map((a, i) => (i === only.root ? at : a)) });
        return partIn(at, only.path);
      },
    }
  );
}
