import type { Expr, Stmt } from '../../../ir/index.js';
import type { FnWrites } from '../../effects.js';
import { collectLocals } from '../expr-utils.js';
import { mapExpr, mapStmt } from '../ir-transform.js';
import { copiesCanReplaceTheLoop, exprNodeCount } from './body.js';
import { analyzeLoop, MAX_TRIP, NO_CONSTS, type ForStmt, type IntConsts } from './trip-count.js';

export const MAX_UNROLLED_NODES = 64;

function copyNameStems(locals: ReadonlySet<string>): Map<string, string> {
  const stems = new Map<string, string>();
  const used = new Set<string>();
  for (const local of locals) {
    const base = local.replace(/^_+|_+$/g, '') || 'v';
    let stem = base;
    for (let n = 1; used.has(stem); n++) stem = `${base}_${n}`;
    used.add(stem);
    stems.set(local, stem);
  }
  return stems;
}

function renameLocals(s: Stmt, newNames: ReadonlyMap<string, string>): Stmt {
  const inExpr = (e: Expr): Expr =>
    mapExpr(e, (x) =>
      (x.op === 'varref' || x.op === 'param') && newNames.has(x.name)
        ? { ...x, name: newNames.get(x.name)! }
        : x,
    );
  const renamed = (name: string): string => newNames.get(name) ?? name;
  const inBody = (body: readonly Stmt[]): Stmt[] => body.map((b) => renameLocals(b, newNames));
  switch (s.s) {
    case 'let':
      return { ...s, name: renamed(s.name), expr: inExpr(s.expr) };
    case 'var':
      return s.init !== undefined
        ? { ...s, name: renamed(s.name), init: inExpr(s.init) }
        : { ...s, name: renamed(s.name) };
    case 'assign':
    case 'assignOp':
      return { ...s, target: inExpr(s.target), expr: inExpr(s.expr) };
    case 'call':
      return { ...s, expr: inExpr(s.expr) };
    case 'return':
      return s.expr !== undefined ? { ...s, expr: inExpr(s.expr) } : s;
    case 'if':
      return {
        ...s,
        arms: s.arms.map((a) => ({ cond: inExpr(a.cond), body: inBody(a.body) })),
        elseBody: s.elseBody && inBody(s.elseBody),
      };
    case 'for':
      return {
        ...s,
        init: renameLocals(s.init, newNames),
        cond: inExpr(s.cond),
        update: renameLocals(s.update, newNames),
        body: inBody(s.body),
      };
    case 'switch':
      return {
        ...s,
        scrut: inExpr(s.scrut),
        cases: s.cases.map((c) => ({ values: c.values, body: inBody(c.body) })),
        defaultBody: s.defaultBody && inBody(s.defaultBody),
      };
    default:
      return s;
  }
}

function withCounterReplaced(s: Stmt, counter: string, value: Expr): Stmt {
  return mapStmt(s, (e) => (e.op === 'varref' && e.name === counter ? value : e));
}

export function loopToCopy(
  s: ForStmt,
  writes: FnWrites,
  maxNodes = MAX_UNROLLED_NODES,
  maxTrip = MAX_TRIP,
  consts: IntConsts = NO_CONSTS,
): ReturnType<typeof analyzeLoop> {
  const loop = analyzeLoop(s, maxTrip, consts);
  if (loop === undefined) return undefined;
  if (!copiesCanReplaceTheLoop(s.body, loop.name, writes)) return undefined;
  const oneCopyGrowsNothing = loop.seq.length <= 1;
  if (!oneCopyGrowsNothing && loop.seq.length * exprNodeCount(s.body) > maxNodes) return undefined;
  return loop;
}

export function tryUnroll(
  s: ForStmt,
  nextSuffix: { n: number },
  writes: FnWrites,
  maxNodes = MAX_UNROLLED_NODES,
  maxTrip = MAX_TRIP,
  consts: IntConsts = NO_CONSTS,
  reserved: Set<string> = new Set(),
  keeps: (turns: number) => boolean = () => false,
): Stmt[] | undefined {
  const loop = loopToCopy(s, writes, maxNodes, maxTrip, consts);
  if (loop === undefined || keeps(loop.seq.length)) return undefined;

  const locals = new Set<string>();
  collectLocals(s.body, locals);
  const stems = copyNameStems(locals);
  const out: Stmt[] = [];
  const clashes = (suffix: number): boolean =>
    [...stems.values()].some((stem) => reserved.has(`_u${suffix}_${stem}`));
  for (const v of loop.seq) {
    let suffix = nextSuffix.n++;
    while (clashes(suffix)) suffix = nextSuffix.n++;
    const newNames = new Map<string, string>();
    // Why: GLSL ES reserves a name that holds `__`, and `_u0_` + `_cse0` would hold one.
    for (const [local, stem] of stems) {
      const name = `_u${suffix}_${stem}`;
      newNames.set(local, name);
      reserved.add(name);
    }
    const value: Expr = { op: 'lit', type: loop.type, value: v };
    for (const st of s.body) {
      const renamed = newNames.size > 0 ? renameLocals(st, newNames) : st;
      out.push(withCounterReplaced(renamed, loop.name, value));
    }
  }
  return out;
}

export function seedSuffix(body: readonly Stmt[]): number {
  const names = new Set<string>();
  collectLocals(body, names);
  let next = 0;
  for (const name of names) {
    const match = /^_u(\d+)_/.exec(name);
    if (match) next = Math.max(next, Number(match[1]) + 1);
  }
  return next;
}
