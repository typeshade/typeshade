import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { isCopy } from '../copied-value.js';
import { isPlace, type Call, type Fn } from './writes.js';

type Member = Extract<Expr, { op: 'member' }>;
type Functions = ReadonlyMap<string, FuncDecl>;

type ModuleName = Extract<Expr, { op: 'varref' }>;

interface PartGiven {
  readonly root: number | ModuleName;
  readonly path: readonly Member[];
}

type GivenBack = ReadonlyMap<string, PartGiven | undefined>;

const LONGEST_PATH = 4;
const OTHER = 'other';
const NOTHING_KNOWN: GivenBack = new Map([[OTHER, undefined]]);

const partKey = (g: PartGiven | undefined): string =>
  g === undefined
    ? OTHER
    : [typeof g.root === 'number' ? g.root : `%${g.root.name}`, ...g.path.map((m) => m.field)].join(
        '.',
      );

const argumentOf = (call: Call, { root }: PartGiven): Expr =>
  typeof root === 'number' ? call.args[root]! : root;

const partIn = (object: Expr, path: readonly Member[]): Expr =>
  path.reduce<Expr>((base, m) => ({ ...m, base }), object);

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
      };
      for (const e of [...sources.returned, ...[...sources.values.values()].flat()]) see(e);
    }
    return [...reached.values()];
  }

  private partsOf(f: FuncDecl): GivenBack {
    const { returned, values, locals } = this.sources.get(f.name)!;
    const out = new Map<string, PartGiven | undefined>();
    const seen = new Set<string>();
    const follow = (e: Expr, path: readonly Member[]): void => {
      if (isCopy(e) || path.length > LONGEST_PATH) out.set(OTHER, undefined);
      else if (e.op === 'member') follow(e.base, [e, ...path]);
      else if (e.op === 'select') {
        follow(e.ifTrue, path);
        follow(e.ifFalse, path);
      } else if (e.op === 'param' || e.op === 'varref') {
        const place = `${e.name}${path.map((m) => `.${m.field}`).join('')}`;
        if (seen.has(place)) return;
        seen.add(place);
        const param = f.params.findIndex((p) => p.name === e.name);
        const from = values.get(e.name) ?? [];
        if (e.op === 'varref' && !locals.has(e.name)) {
          out.set(partKey({ root: e, path }), { root: e, path });
          return;
        }
        if (param >= 0) out.set(partKey({ root: param, path }), { root: param, path });
        else if (from.length === 0) out.set(OTHER, undefined);
        for (const value of from) follow(value, path);
      } else if (e.op === 'call' && this.byName.has(e.fn)) {
        for (const g of (this.known.get(e.fn) ?? new Map()).values()) {
          if (g === undefined) out.set(OTHER, undefined);
          else follow(argumentOf(e, g), [...g.path, ...path]);
        }
      } else out.set(OTHER, undefined);
    };
    for (const e of returned) follow(e, []);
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

export function objectsGivenBy(e: Expr, fn: Fn): readonly Expr[] {
  if (isCopy(e)) return [];
  if (isPlace(e)) return [e];
  if (e.op === 'member') return objectsGivenBy(e.base, fn).map((base) => ({ ...e, base }));
  if (e.op === 'select') return [e.ifTrue, e.ifFalse].flatMap((arm) => objectsGivenBy(arm, fn));
  if (e.op !== 'call') return [];
  return [...givenBy(e, fn).values()].flatMap((g) =>
    g === undefined ? [] : objectsGivenBy(argumentOf(e, g), fn).map((o) => partIn(o, g.path)),
  );
}

export function hiddenPlacesGivenBy(e: Expr, fn: Fn): readonly Expr[] {
  if (isCopy(e)) return [];
  if (e.op === 'member') return hiddenPlacesGivenBy(e.base, fn).map((base) => ({ ...e, base }));
  if (e.op === 'select')
    return [e.ifTrue, e.ifFalse].flatMap((arm) => hiddenPlacesGivenBy(arm, fn));
  if (e.op !== 'call') return [];
  const table = tableOf(fn);
  return [...table.of(e).values()].flatMap((g) => {
    if (g === undefined) return [];
    if (typeof g.root !== 'number') return hidesRoot(g, table, fn) ? [partIn(g.root, g.path)] : [];
    return hiddenPlacesGivenBy(e.args[g.root]!, fn).map((o) => partIn(o, g.path));
  });
}

export interface OnePlace {
  readonly place: Expr;
  readonly runOn: (object: Expr, run: (call: Expr) => void) => Expr;
}

export function onePlaceGivenBy(e: Expr, fn: Fn): OnePlace | undefined {
  if (isCopy(e)) return undefined;
  if (isPlace(e)) return { place: e, runOn: (object) => object };
  if (e.op === 'member') {
    const base = onePlaceGivenBy(e.base, fn);
    return base && { ...base, runOn: (object, run) => ({ ...e, base: base.runOn(object, run) }) };
  }
  if (e.op !== 'call') return undefined;
  const given = [...givenBy(e, fn).values()];
  const [only] = given;
  if (only === undefined || given.length > 1) return undefined;
  const inner = onePlaceGivenBy(argumentOf(e, only), fn);
  return (
    inner && {
      place: inner.place,
      runOn: (object, run) => {
        const at = inner.runOn(object, run);
        run({ ...e, args: e.args.map((a, i) => (i === only.root ? at : a)) });
        return partIn(at, only.path);
      },
    }
  );
}
