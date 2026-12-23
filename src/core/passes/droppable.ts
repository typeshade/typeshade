import type { Expr, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { isKnownIntrinsic } from '../intrinsics.js';
import { EFFECTFUL_INTRINSICS, exprHasEffect, fnWrites, type FnWrites } from './effects.js';
import { bodyHasRaw } from './opt/expr-utils/statements.js';

export type Droppable = (e: Expr) => boolean;

const droppableFunctions = new WeakMap<FnWrites, ReadonlySet<string>>();

function bodyDiscards(body: readonly Stmt[]): boolean {
  let found = false;
  const scan = (s: Stmt): void => {
    if (s.s === 'discard') found = true;
    eachStmtExpr(s, () => {}, scan);
  };
  for (const s of body) scan(s);
  return found;
}

function canDrop(e: Expr, writes: FnWrites, pure: ReadonlySet<string>): boolean {
  if (exprHasEffect(e, writes)) return false;
  let safe = true;
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    if (
      EFFECTFUL_INTRINSICS.has(x.fn) ||
      (!pure.has(x.fn) && (writes.has(x.fn) || x.declRef !== undefined || !isKnownIntrinsic(x.fn)))
    )
      safe = false;
  });
  return safe;
}

export function prepareDroppable(m: ModuleDecl): void {
  const writes = fnWrites(m);
  if (droppableFunctions.has(writes)) return;
  const pure = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs) {
      if (
        pure.has(f.name) ||
        (writes.get(f.name)?.size ?? 0) > 0 ||
        f.params.some((p) => p.mode === 'inout') ||
        bodyHasRaw(f.body) ||
        bodyDiscards(f.body)
      )
        continue;
      let safe = true;
      for (const s of f.body)
        eachStmtExpr(s, (e) => {
          if (!canDrop(e, writes, pure)) safe = false;
        });
      if (!safe) continue;
      pure.add(f.name);
      changed = true;
    }
  }
  droppableFunctions.set(writes, pure);
}

export function droppableIn(m: ModuleDecl): Droppable {
  prepareDroppable(m);
  const writes = fnWrites(m);
  const pure = droppableFunctions.get(writes)!;
  return (e) => canDrop(e, writes, pure);
}
