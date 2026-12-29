// Implements: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr, FuncDecl, ModuleDecl, ModuleVarDecl, Stmt } from '../../ir/nodes.js';
import { boolT, voidT } from '../../ir/types.js';
import { hostSpellingsOf } from '../../host-spelling.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { asModuleConstant } from '../constant-literals.js';
import { bodyHasRaw } from '../opt/dce.js';
import { collectLocals } from '../opt/expr-utils/statements.js';
import { markMade } from '../../ir/made.js';

export const startAssignments = (
  vars: readonly ModuleVarDecl[],
  spelling: (name: string) => string,
  settle: (initializer: Expr) => Expr,
): Stmt[] =>
  vars.map((v) => ({
    s: 'assign',
    target: { op: 'varref', type: v.type, name: spelling(v.name) },
    expr: asModuleConstant(settle(v.init!)),
  }));

function mayName(fn: FuncDecl, name: string): boolean {
  if (bodyHasRaw(fn.body)) return true;
  const own = new Set(fn.params.map((p) => p.name));
  collectLocals(fn.body, own);
  if (own.has(name)) return false;
  let hit = false;
  for (const s of fn.body)
    eachStmtExpr(s, (e) => {
      eachExpr(e, (x) => {
        hit ||= x.op === 'varref' && x.name === name;
      });
    });
  return hit;
}

interface Start {
  readonly fn: FuncDecl;
  readonly flag: ModuleVarDecl;
  readonly call: Stmt;
}

const literal = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });

function startOf(
  v: ModuleVarDecl,
  fresh: (name: string) => string,
  settle: (initializer: Expr) => Expr,
): Start {
  const name = fresh(`start_${v.name}`);
  const flag: ModuleVarDecl = {
    name: fresh(`started_${v.name}`),
    space: 'private',
    type: boolT,
    init: literal(false),
  };
  const started: Expr = { op: 'varref', type: boolT, name: flag.name };
  const fn = markMade({
    name,
    params: [],
    ret: voidT,
    body: [
      {
        s: 'if',
        arms: [
          {
            cond: { op: 'compare', type: boolT, cop: '==', a: started, b: literal(false) },
            body: [
              { s: 'assign', target: started, expr: literal(true) },
              ...startAssignments([v], (own) => own, settle),
            ],
          },
        ],
      },
    ],
  });
  return {
    fn,
    flag,
    call: { s: 'call', expr: { op: 'call', type: voidT, fn: name, args: [], declRef: fn } },
  };
}

export function startInFunctions(
  m: ModuleDecl,
  late: readonly ModuleVarDecl[],
  fresh: (name: string) => string,
  settle: (initializer: Expr) => Expr,
): ModuleDecl {
  const host = new Set([...hostSpellingsOf(m, 'wgsl'), ...hostSpellingsOf(m, 'glsl')]);
  const free = (name: string): string => {
    let spelling = fresh(name);
    while (host.has(spelling)) spelling = fresh(name);
    return spelling;
  };
  const starts = new Map(late.map((v) => [v.name, startOf(v, free, settle)]));
  const all = [...starts.values()];
  return {
    ...m,
    vars: [...m.vars!, ...all.map((s) => s.flag)],
    funcs: [
      ...all.map((s) => s.fn),
      ...m.funcs.map((fn) => {
        const calls = [...starts].filter(([name]) => mayName(fn, name)).map(([, s]) => s.call);
        return calls.length === 0 ? fn : { ...fn, body: [...calls, ...fn.body] };
      }),
    ],
  };
}
