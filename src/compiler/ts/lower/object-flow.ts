// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { isObjectType } from '../object-type.js';

type For = Stmt & { readonly s: 'for' };

export interface ReachedWrite {
  readonly at: Expr | Stmt;
  readonly statement: Stmt;
  readonly root: string;
}

export interface Followed {
  readonly writes: readonly ReachedWrite[];
  readonly keeps: boolean;
}

type Held = ReadonlySet<string> | undefined;
type Effect = { readonly writes: boolean; readonly keeps: boolean };

const joined = (states: readonly Held[]): Held => {
  const reached = states.filter((s) => s !== undefined);
  return reached.length === 0 ? undefined : new Set(reached.flatMap((s) => [...s]));
};

const same = (a: Held, b: Held): boolean =>
  a === b ||
  (a !== undefined && b !== undefined && a.size === b.size && [...a].every((n) => b.has(n)));

function placeRoot(e: Expr): { readonly name: string; readonly whole: boolean } | undefined {
  let at = e;
  while (at.op === 'member' || at.op === 'index') at = at.base;
  return at.op === 'varref' || at.op === 'param' ? { name: at.name, whole: at === e } : undefined;
}

const always = (e: Expr, value: boolean): boolean => e.op === 'lit' && e.value === value;

export function followObject(
  f: FuncDecl,
  names: readonly string[],
  effectOf: (fn: string, parameter: number) => Effect | undefined,
  begin?: Stmt,
): Followed {
  const writes = new Map<Expr | Stmt, ReachedWrite>();
  const exits: Held[] = [];
  const breaks: Held[][] = [];
  const continues: Held[][] = [];
  let statement = f.body[0]!;
  const reach = (at: Expr | Stmt, root: string): void => {
    if (!writes.has(at)) writes.set(at, { at, statement, root });
  };

  const without = (name: string, held: Held): Held =>
    held === undefined ? undefined : new Set([...held].filter((n) => n !== name));

  const run = (e: Expr, before: Held): Held => {
    if (before === undefined) return undefined;
    if (e.op === 'logical') {
      const left = run(e.a, before);
      return joined([left, run(e.b, left)]);
    }
    let held: Held = before;
    mapChildren(e, (child) => {
      held = run(child, held);
      return child;
    });
    if (e.op === 'select' || e.op === 'matchExpr') return joined([before, held]);
    if (e.op !== 'call') return held;
    e.args.forEach((arg, i) => {
      const root = placeRoot(arg);
      if (root === undefined || held?.has(root.name) !== true) return;
      const effect = effectOf(e.fn, i);
      if (effect?.writes === true) reach(e, root.name);
      if (effect?.keeps === false && root.whole) held = without(root.name, held);
    });
    return held;
  };

  const loop = (st: For, entry: Held): Held => {
    const start = step(st.init, entry);
    const endless = always(st.cond, true);
    const runs = endless || (st.counted?.trips ?? 0) > 0;
    for (let head = start; ;) {
      const tested = run(st.cond, head);
      breaks.push([]);
      continues.push([]);
      const end = all(st.body, always(st.cond, false) ? undefined : tested);
      const left = breaks.pop()!;
      const again = step(st.update, joined([end, ...continues.pop()!]));
      const next = joined([start, again]);
      if (same(next, head))
        return joined([...left, endless ? undefined : runs ? run(st.cond, again) : tested]);
      head = next;
    }
  };

  const step = (st: Stmt, held: Held): Held => {
    if (held === undefined) return undefined;
    statement = st;
    if (st === begin) return new Set(names);
    switch (st.s) {
      case 'let':
        return run(st.expr, held);
      case 'var':
        return st.init === undefined ? held : run(st.init, held);
      case 'assign':
      case 'assignOp': {
        const after = run(st.target, run(st.expr, held));
        const root = placeRoot(st.target);
        if (root === undefined || after === undefined) return after;
        if (root.whole) return without(root.name, after);
        if (after.has(root.name)) reach(st, root.name);
        return after;
      }
      case 'call':
        return run(st.expr, held);
      case 'return':
        exits.push(st.expr === undefined ? held : run(st.expr, held));
        return undefined;
      case 'if': {
        const ends: Held[] = [];
        let at: Held = held;
        for (const { cond, body } of st.arms) {
          const tested = run(cond, at);
          if (!always(cond, false)) ends.push(all(body, tested));
          at = always(cond, true) ? undefined : tested;
        }
        return joined([...ends, all(st.elseBody ?? [], at)]);
      }
      case 'for':
        return loop(st, held);
      case 'switch': {
        const at = run(st.scrut, held);
        breaks.push([]);
        const ends = st.cases.map((c) => all(c.body, at));
        ends.push(st.defaultBody === undefined ? at : all(st.defaultBody, at));
        return joined([...ends, ...breaks.pop()!]);
      }
      case 'break':
        breaks.at(-1)?.push(held);
        return undefined;
      case 'continue':
        continues.at(-1)?.push(held);
        return undefined;
      case 'discard':
        return undefined;
      default:
        return held;
    }
  };
  const all = (body: readonly Stmt[], held: Held): Held =>
    body.reduce((at: Held, st) => step(st, at), held);

  exits.push(all(f.body, new Set(begin === undefined ? names : [])));
  return {
    writes: [...writes.values()],
    keeps: exits.some((s) => names.some((n) => s?.has(n) === true)),
  };
}

export function effectsOnObjects(
  funcs: readonly FuncDecl[],
): (fn: string, parameter: number) => Effect | undefined {
  const effects = new Map<string, Effect>();
  const effectOf = (fn: string, parameter: number): Effect | undefined =>
    effects.get(`${fn}#${parameter}`);
  const taken = funcs.flatMap((f) =>
    f.params.flatMap((p, i) =>
      p.mode === 'inout' && isObjectType(p.type)
        ? [{ f, name: p.name, key: `${f.name}#${i}` }]
        : [],
    ),
  );
  for (const { key } of taken) effects.set(key, { writes: false, keeps: false });
  for (let changed = true; changed;) {
    changed = false;
    for (const { f, name, key } of taken) {
      const followed = followObject(f, [name], effectOf);
      const effect = { writes: followed.writes.length > 0, keeps: followed.keeps };
      const known = effects.get(key)!;
      if (effect.writes === known.writes && effect.keeps === known.keeps) continue;
      effects.set(key, effect);
      changed = true;
    }
  }
  return effectOf;
}
