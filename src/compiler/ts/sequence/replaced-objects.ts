import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { Moved } from './pending.js';

interface Path {
  readonly root: string;
  readonly steps: readonly string[];
}

const DEEPEST = 6;

function pathOf(e: Expr): Path | undefined {
  if (e.op === 'varref' || e.op === 'param') return { root: e.name, steps: [] };
  if (e.op !== 'member' && e.op !== 'index') return undefined;
  const base = pathOf(e.base);
  const step = e.op === 'member' ? e.field : '[]';
  return base === undefined ? undefined : { root: base.root, steps: [...base.steps, step] };
}

const holds = (outer: Path, inner: Path): boolean =>
  outer.root === inner.root && outer.steps.every((step, i) => step === inner.steps[i]);

export type ReplacedBy = ReadonlyMap<string, readonly Path[]>;

function replacedIn(
  e: Expr,
  by: ReplacedBy,
  functions: ReadonlyMap<string, FuncDecl>,
  see: (p: Path) => void,
): void {
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    const params = functions.get(x.fn)?.params ?? [];
    for (const p of by.get(x.fn) ?? []) {
      const at = params.findIndex((q) => q.name === p.root);
      const into = at < 0 ? { root: p.root, steps: [] } : pathOf(x.args[at]!);
      if (into === undefined) continue;
      see({ root: into.root, steps: [...into.steps, ...p.steps].slice(0, DEEPEST) });
    }
  });
}

export function replacedObjects(
  functions: ReadonlyMap<string, FuncDecl>,
  localsOf: (f: FuncDecl) => ReadonlySet<string>,
): ReplacedBy {
  const by = new Map<string, Path[]>([...functions.keys()].map((name) => [name, []]));
  let grew = true;
  const follow = (f: FuncDecl): void => {
    const known = by.get(f.name)!;
    const locals = localsOf(f);
    const add = (p: Path | undefined): void => {
      if (p === undefined || locals.has(p.root)) return;
      if (known.some((k) => k.root === p.root && k.steps.join() === p.steps.join())) return;
      known.push(p);
      grew = true;
    };
    const step = (s: Stmt): void => {
      if (s.s === 'assign') add(pathOf(s.target));
      eachStmtExpr(s, (e) => replacedIn(e, by, functions, add), step);
    };
    f.body.forEach(step);
  };
  while (grew) {
    grew = false;
    functions.forEach(follow);
  }
  return by;
}

export function mayReplace(
  object: Expr,
  later: readonly Expr[],
  pending: ReadonlyMap<string, Moved>,
  by: ReplacedBy,
  functions: ReadonlyMap<string, FuncDecl>,
): boolean {
  const path = pathOf(object);
  if (path === undefined) return true;
  let found = false;
  const seen = new Set<string>();
  const visit = (e: Expr): void => {
    replacedIn(e, by, functions, (p) => (found ||= holds(p, path)));
    eachExpr(e, (x) => {
      if (x.op === 'varref') runs(x.name);
    });
  };
  const runs = (name: string): void => {
    const moved = pending.get(name);
    if (moved === undefined || seen.has(name)) return;
    seen.add(name);
    for (const s of moved.statements) eachStmtExpr(s, visit);
  };
  later.forEach(visit);
  return found;
}
