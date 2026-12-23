import type { Expr, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { F32, bin } from '../grad/expr-constructors.js';
import { refuse } from '../grad/refusal.js';
import { isDiffType } from '../grad/tangent-types.js';

export const I32: ShaderType = { kind: 'scalar', scalar: 'i32' };
export const BOOL: ShaderType = { kind: 'scalar', scalar: 'bool' };
export const ilit = (value: number): Expr => ({ op: 'lit', type: I32, value });
export const vref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
export const assign = (target: Expr, expr: Expr): Stmt => ({ s: 'assign', target, expr });
export const eq = (a: Expr, b: Expr): Expr => ({ op: 'compare', type: BOOL, cop: '==', a, b });
export const sel = (cond: Expr, ifTrue: Expr, ifFalse: Expr): Expr => ({
  op: 'select',
  type: ifTrue.type,
  cond,
  ifTrue,
  ifFalse,
});

export function carries(t: ShaderType): boolean {
  return isDiffType(t) || t.kind === 'struct' || t.kind === 'array';
}

export function outer(u: Expr, v: Expr, M: ShaderType): Expr {
  if (M.kind !== 'mat') throw refuse('an outer product needs a matrix type');
  const col: ShaderType = { kind: 'vec', n: M.rows, elem: 'f32' };
  return {
    op: 'construct',
    type: M,
    args: Array.from({ length: M.cols }, (_, j) =>
      bin('*', u, { op: 'index', type: F32, base: v, idx: ilit(j) }, col),
    ),
  };
}

export function transposed(M: ShaderType): ShaderType {
  if (M.kind !== 'mat') return M;
  return { ...M, cols: M.rows, rows: M.cols };
}

export function lvalue(e: Expr): Expr | undefined {
  if (e.op === 'varref' || e.op === 'param') return e;
  if (e.op === 'index' && e.base.type.kind === 'vec')
    return lvalue(e.base) === undefined ? undefined : e;
  // Why: the CPU oracle does not write through a matrix column, so a component of one
  // (`m[j].x`) is no path and the column is accumulated whole.
  if (
    e.op === 'member' &&
    e.base.type.kind === 'vec' &&
    e.field.length === 1 &&
    !(e.base.op === 'index' && e.base.base.type.kind === 'mat')
  )
    return lvalue(e.base) === undefined ? undefined : e;
  return undefined;
}

export function forChildren(e: Expr, f: (c: Expr) => void): void {
  switch (e.op) {
    case 'binop':
    case 'compare':
    case 'logical':
      f(e.a);
      f(e.b);
      return;
    case 'unop':
      f(e.a);
      return;
    case 'call':
    case 'construct':
      e.args.forEach(f);
      return;
    case 'member':
      f(e.base);
      return;
    case 'index':
      f(e.base);
      f(e.idx);
      return;
    case 'select':
      f(e.cond);
      f(e.ifTrue);
      f(e.ifFalse);
      return;
    case 'matchExpr':
      f(e.scrutinee);
      e.cases.forEach(([, x]) => f(x));
      f(e.default);
      return;
    default:
      return;
  }
}

export function readNames(e: Expr, into: Set<string>): void {
  if (e.op === 'varref' || e.op === 'param') into.add(e.name);
  forChildren(e, (c) => readNames(c, into));
}

export const forLoop = (init: Stmt, cond: Expr, update: Stmt, body: Stmt[]): Stmt => ({
  s: 'for',
  init,
  cond,
  update,
  body,
});
