import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import {
  changesSomething,
  callReadsAny,
  EFFECTFUL_INTRINSICS,
  type FnReads,
  type FnWrites,
} from '../effects.js';
import { hostCallCount, reachesHost } from '../host-calls.js';

export interface Order {
  readonly writes: FnWrites;
  readonly reads: FnReads;
  readonly discarding: ReadonlySet<string>;
  readonly shared: ReadonlySet<string>;
  readonly stage: FuncDecl['stage'];
}

export function discardingFns(m: ModuleDecl): ReadonlySet<string> {
  const out = new Set<string>();
  const holds = (s: Stmt): boolean => {
    let found = s.s === 'discard' || s.s === 'raw';
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && out.has(x.fn)) found = true;
        }),
      (inner) => {
        found = holds(inner) || found;
      },
    );
    return found;
  };
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of m.funcs)
      if (!out.has(f.name) && f.body.some(holds)) {
        out.add(f.name);
        grew = true;
      }
  }
  return out;
}

const changes = (order: Order, fn: string): boolean =>
  EFFECTFUL_INTRINSICS.has(fn) || order.discarding.has(fn) || changesSomething(fn, order.writes);

export function acts(order: Order, e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && changes(order, x.fn)) found = true;
  });
  return found;
}

export function readsAny(order: Order, e: Expr, names: ReadonlySet<string>): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'externref') found ||= names.has(x.name);
    else found ||= callReadsAny(x, names, order.reads);
  });
  return found;
}

export function hasEffect(order: Order, written: ReadonlySet<string>, e: Expr): boolean {
  const moving = (n: string): boolean => order.shared.has(n) || written.has(n);
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'externref') found = true;
    else if (x.op === 'call')
      found ||= changes(order, x.fn) || [...(order.reads.get(x.fn) ?? [])].some(moving);
    else if (x.op === 'varref' || x.op === 'param') found ||= moving(x.name);
  });
  return found;
}

const floats = (t: ShaderType): boolean =>
  t.kind === 'mat' || ((t.kind === 'scalar' || t.kind === 'vec') && elementOf(t) === 'f32');

const elementOf = (t: ShaderType & { kind: 'scalar' | 'vec' }): string =>
  t.kind === 'scalar' ? t.scalar : t.elem;

export const keepsOperands = (bop: string, type: ShaderType): boolean =>
  bop !== '%' && floats(type);

const keepsInPlace = (order: Order, e: Expr): boolean =>
  (e.op === 'construct' && (e.type.kind !== 'struct' || order.stage === 'vertex')) ||
  e.op === 'member' ||
  (e.op === 'unop' && floats(e.type)) ||
  (e.op === 'binop' && keepsOperands(e.bop, e.type));

function childrenOf(e: Expr): Expr[] {
  const out: Expr[] = [];
  mapChildren(e, (c) => {
    out.push(c);
    return c;
  });
  return out;
}

export function directHostCall(
  order: Order,
  written: ReadonlySet<string>,
  e: Expr,
): Expr | undefined {
  if (e.op === 'call' && reachesHost(e.fn, order.writes))
    return e.args.some((a) => acts(order, a)) ? undefined : e;
  if (!keepsInPlace(order, e)) return undefined;
  const kids = childrenOf(e);
  const at = kids.findIndex((k) => hostCallCount(k, order.writes) > 0);
  if (at < 0 || kids.slice(at + 1).some((k) => hasEffect(order, written, k))) return undefined;
  return directHostCall(order, written, kids[at]!);
}
