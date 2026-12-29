import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr, mapStmtExpr } from '../../ir/visit.js';
import { fnWrites, type FnWrites } from '../../passes/effects.js';
import {
  freshTemp,
  namesVisibleIn,
  tempCounter,
  type TempCounter,
} from '../../passes/fresh-names.js';
import { bodyHasRaw } from '../../passes/opt/expr-utils.js';
import { intConsts, type IntConsts } from '../../passes/opt/unroll.js';
import { loopToCopy } from '../../passes/opt/unroll/copies.js';
import type { ForStmt } from '../../passes/opt/unroll/trip-count.js';

export const LEFT = '_left';

interface Scope {
  readonly consts: IntConsts;
  readonly writes: FnWrites;
  readonly names: TempCounter;
}

function reads(body: readonly Stmt[], name: string): boolean {
  let found = false;
  for (const s of body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'varref' && x.name === name) found = true;
      }),
    );
  return found;
}

function countingDown(s: ForStmt, scope: Scope): ForStmt {
  const loop = loopToCopy(s, scope.writes, undefined, undefined, scope.consts);
  if (loop === undefined || loop.seq.length < 2) return s;
  const trips = loop.seq.length;

  const type: ShaderType = loop.type;
  const lit = (value: number): Expr => ({ op: 'lit', type, value });
  const left: Expr = { op: 'varref', type, name: freshTemp(LEFT, scope.names) };
  const minus = (a: Expr, b: Expr): Expr => ({
    op: 'binop',
    type,
    bop: '-',
    a,
    b,
  });
  const first = loop.seq[0]!;
  const step = loop.seq[1]! - first;
  if (step < 0) return s;
  const stepsLeft: Expr =
    step === 1 ? left : { op: 'binop', type, bop: '*', a: lit(step), b: left };
  const counter: Stmt[] = reads(s.body, loop.name)
    ? [{ s: 'let', name: loop.name, expr: minus(lit(first + step * trips), stepsLeft) }]
    : [];
  const { counted: _, ...open } = s;
  return {
    ...open,
    init: { s: 'var', name: left.name, type, init: lit(trips) },
    cond: {
      op: 'compare',
      type: { kind: 'scalar', scalar: 'bool' },
      cop: '>',
      a: left,
      b: lit(0),
    },
    update: { s: 'assign', target: left, expr: minus(left, lit(1)) },
    body: [...counter, ...s.body],
  };
}

function inStmt(s: Stmt, scope: Scope): Stmt {
  const inner = mapStmtExpr(
    s,
    (e) => e,
    (b) => inStmt(b, scope),
  );
  return inner.s === 'for' ? countingDown(inner, scope) : inner;
}

// Why: FXC (ANGLE on Direct3D 11) unrolls `i = i + 1` whatever the size of the copies and does
// not unroll `i = i - 1` by choice, and its time grows with the square of the instructions.
export function countLargeLoopsDown(m: ModuleDecl): ModuleDecl {
  const consts = intConsts(m);
  const writes = fnWrites(m);
  return {
    ...m,
    funcs: m.funcs.map((f): FuncDecl => {
      if (bodyHasRaw(f.body)) return f;
      const visible = namesVisibleIn(m, f);
      const names = tempCounter([LEFT], visible, visible);
      const scope = { consts, writes, names };
      return { ...f, body: f.body.map((s) => inStmt(s, scope)) };
    }),
  };
}
