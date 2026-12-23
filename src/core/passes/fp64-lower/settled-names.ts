import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { bodyHasRaw } from '../opt/expr-utils/statements.js';
import { cancels } from './cancelling.js';
import { isComputed, loadsOf } from './computed.js';
import { holdsF64 } from './usage.js';

interface Write {
  readonly by: Stmt;
  readonly value: Expr;
  readonly whole: boolean;
  readonly loops: readonly Stmt[];
}

interface Operand {
  readonly x: Expr;
  readonly loops: readonly Stmt[];
}

interface Locals {
  readonly writes: ReadonlyMap<string, readonly Write[]>;
  readonly cancelled: readonly Operand[];
}

export interface SettledNames {
  readonly computed: ReadonlySet<string>;
  readonly settledWrites: ReadonlySet<Stmt>;
}

const rootOf = (place: Expr): Expr =>
  place.op === 'member' || place.op === 'index' ? rootOf(place.base) : place;

function localsOf(
  f: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  moduleNames: ReadonlySet<string>,
): Locals {
  const writes = new Map<string, Write[]>();
  const elsewhere = new Set([...moduleNames, ...f.params.map((p) => p.name)]);
  const cancelled: Operand[] = [];

  const declares = (name: string, type: ShaderType): void => {
    if (!holdsF64(type)) elsewhere.add(name);
    else if (!writes.has(name)) writes.set(name, []);
  };
  const reads = (e: Expr, loops: readonly Stmt[]): void => {
    if (cancels(e))
      for (const x of e.op === 'binop' ? [e.a, e.b] : e.op === 'call' ? e.args : [])
        cancelled.push({ x, loops });
    if (e.op !== 'call') return;
    funcs.get(e.fn)?.params.forEach((p, i) => {
      const root = p.mode === 'inout' ? rootOf(e.args[i]!) : undefined;
      if (root?.op === 'varref') elsewhere.add(root.name);
    });
  };
  const takes = (place: Expr, value: Expr, by: Stmt, loops: readonly Stmt[]): void => {
    const root = rootOf(place);
    if (root.op === 'varref')
      writes.get(root.name)?.push({ by, value, whole: place === root, loops });
  };
  const visit = (s: Stmt, loops: readonly Stmt[]): void => {
    if (s.s === 'let' || s.s === 'var') {
      const [type, value] = s.s === 'let' ? [s.expr.type, s.expr] : [s.type, s.init];
      declares(s.name, type);
      if (value !== undefined) takes({ op: 'varref', type, name: s.name }, value, s, loops);
    } else if (s.s === 'assign') takes(s.target, s.expr, s, loops);
    else if (s.s === 'assignOp') {
      const { target, bop, expr } = s;
      const value: Expr = { op: 'binop', type: target.type, bop, a: target, b: expr };
      takes(target, value, s, loops);
      reads(value, loops);
    }
    const inside = s.s === 'for' ? [...loops, s] : loops;
    eachStmtExpr(
      s,
      (e) => eachExpr(e, (x) => reads(x, inside)),
      (child) => visit(child, s.s === 'for' && child === s.init ? loops : inside),
    );
  };
  f.body.forEach((s) => visit(s, []));
  for (const name of elsewhere) writes.delete(name);
  return { writes, cancelled };
}

function computedNames({ writes }: Locals, isSettled: (w: Write) => boolean): ReadonlySet<string> {
  const names = new Set(writes.keys());
  for (let before = -1; before !== names.size;) {
    before = names.size;
    for (const name of [...names])
      if (!writes.get(name)!.every((w) => isSettled(w) || isComputed(w.value, names)))
        names.delete(name);
  }
  return names;
}

export function settledNames(
  f: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  moduleNames: ReadonlySet<string>,
): SettledNames {
  const settledWrites = new Set<Stmt>();
  if (bodyHasRaw(f.body)) return { computed: new Set(), settledWrites };
  const locals = localsOf(f, funcs, moduleNames);
  const isSettled = (w: Write): boolean => settledWrites.has(w.by);
  let computed = computedNames(locals, isSettled);

  const isBefore = (loop: Stmt, w: Write): boolean => w.whole && !w.loops.includes(loop);
  const reached = new Map<Stmt, ReadonlySet<string>>();
  const reachedBefore = (loop: Stmt): ReadonlySet<string> => {
    const names =
      reached.get(loop) ?? computedNames(locals, (w) => isSettled(w) || isBefore(loop, w));
    reached.set(loop, names);
    return names;
  };
  const settleBefore = (loop: Stmt, x: Expr, seen = new Set<string>()): void => {
    for (const load of loadsOf(x)) {
      if (load.op !== 'varref' || computed.has(load.name) || seen.has(load.name)) continue;
      seen.add(load.name);
      for (const w of locals.writes.get(load.name)!) {
        if (isComputed(w.value, computed)) continue;
        if (isBefore(loop, w)) settledWrites.add(w.by);
        else settleBefore(loop, w.value, seen);
      }
    }
  };
  for (const { x, loops } of locals.cancelled) {
    if (isComputed(x, computed)) continue;
    const loop = loops.find((l) => isComputed(x, reachedBefore(l)));
    if (loop === undefined) continue;
    settleBefore(loop, x);
    computed = computedNames(locals, isSettled);
  }
  return { computed, settledWrites };
}
