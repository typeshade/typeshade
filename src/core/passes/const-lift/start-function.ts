// Implements: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr, FuncDecl, ModuleDecl, ModuleVarDecl, Stmt } from '../../ir/nodes.js';
import { boolT, voidT } from '../../ir/types.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { collectLocals } from '../opt/expr-utils/statements.js';

export const startAssignments = (
  vars: readonly ModuleVarDecl[],
  spelling: (name: string) => string,
): Stmt[] =>
  vars.map((v) => ({
    s: 'assign',
    target: { op: 'varref', type: v.type, name: spelling(v.name) },
    expr: v.init!,
  }));

function names(fn: FuncDecl, vars: ReadonlySet<string>): boolean {
  const own = new Set(fn.params.map((p) => p.name));
  collectLocals(fn.body, own);
  let hit = false;
  for (const s of fn.body)
    eachStmtExpr(s, (e) => {
      eachExpr(e, (x) => {
        hit ||= x.op === 'varref' && vars.has(x.name) && !own.has(x.name);
      });
    });
  return hit;
}

export function startInFunctions(
  m: ModuleDecl,
  late: readonly ModuleVarDecl[],
  fresh: (name: string) => string,
): ModuleDecl {
  const lateNames = new Set(late.map((v) => v.name));
  if (!m.funcs.some((fn) => names(fn, lateNames))) return m;
  const start = fresh(`start_${late[0]!.name}`);
  const started = fresh(`started_${late[0]!.name}`);
  const flag: Expr = { op: 'varref', type: boolT, name: started };
  const lit = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });
  const startFn: FuncDecl = {
    name: start,
    params: [],
    ret: voidT,
    body: [
      {
        s: 'if',
        arms: [
          {
            cond: { op: 'compare', type: boolT, cop: '==', a: flag, b: lit(false) },
            body: [
              { s: 'assign', target: flag, expr: lit(true) },
              ...startAssignments(late, (name) => name),
            ],
          },
        ],
      },
    ],
  };
  const call: Stmt = {
    s: 'call',
    expr: { op: 'call', type: startFn.ret, fn: start, args: [], declRef: startFn },
  };
  return {
    ...m,
    vars: [...m.vars!, { name: started, space: 'private', type: boolT, init: lit(false) }],
    funcs: [
      startFn,
      ...m.funcs.map((fn) => (names(fn, lateNames) ? { ...fn, body: [call, ...fn.body] } : fn)),
    ],
  };
}
