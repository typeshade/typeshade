import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { Moved } from './pending.js';

interface Path {
  readonly root: string;
  readonly steps: readonly string[];
}

const DEEPEST = 6;
const ANY_ELEMENT = '[]';

function stepOf(e: Extract<Expr, { op: 'member' | 'index' }>): string {
  if (e.op === 'member') return e.field;
  return e.idx.op === 'lit' ? `[${String(e.idx.value)}]` : ANY_ELEMENT;
}

function pathOf(e: Expr): Path | undefined {
  if (e.op === 'varref' || e.op === 'param') return { root: e.name, steps: [] };
  if (e.op !== 'member' && e.op !== 'index') return undefined;
  const base = pathOf(e.base);
  return base && { root: base.root, steps: [...base.steps, stepOf(e)] };
}

const mayBeOneStep = (a: string, b: string): boolean =>
  a === b || (a.startsWith('[') && b.startsWith('[') && (a === ANY_ELEMENT || b === ANY_ELEMENT));

const mayHold = (outer: Path, inner: Path): boolean =>
  outer.root === inner.root &&
  outer.steps.length <= inner.steps.length &&
  outer.steps.every((step, i) => mayBeOneStep(step, inner.steps[i]!));

export type StoresOf = ReadonlyMap<string, readonly Path[]>;

function storesIn(
  e: Expr,
  by: StoresOf,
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

export function storesOfFunctions(
  functions: ReadonlyMap<string, FuncDecl>,
  localsOf: (f: FuncDecl) => ReadonlySet<string>,
): StoresOf {
  const by = new Map<string, Path[]>([...functions.keys()].map((name) => [name, []]));
  const known = new Set<string>();
  let grew = true;
  const follow = (f: FuncDecl): void => {
    const locals = localsOf(f);
    const add = (p: Path | undefined): void => {
      if (p === undefined || locals.has(p.root)) return;
      const key = [f.name, p.root, ...p.steps].join(' ');
      if (known.has(key)) return;
      known.add(key);
      by.get(f.name)!.push(p);
      grew = true;
    };
    const step = (s: Stmt): void => {
      if (s.s === 'assign' || s.s === 'assignOp') add(pathOf(s.target));
      eachStmtExpr(s, (e) => storesIn(e, by, functions, add), step);
    };
    f.body.forEach(step);
  };
  while (grew) {
    grew = false;
    functions.forEach(follow);
  }
  return by;
}

export type Fate = 'kept' | 'replaced' | 'replaced and written';

export function fateOf(
  object: Expr,
  later: readonly Expr[],
  pending: ReadonlyMap<string, Moved>,
  by: StoresOf,
  functions: ReadonlyMap<string, FuncDecl>,
): Fate {
  const path = pathOf(object);
  let replaced = false;
  let written = false;
  const seen = new Set<string>();
  const visit = (e: Expr): void => {
    storesIn(e, by, functions, (p) => {
      if (path === undefined) return;
      if (mayHold(p, path)) replaced = true;
      else if (mayHold(path, p)) written = true;
    });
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
  if (!replaced) return 'kept';
  return written ? 'replaced and written' : 'replaced';
}
