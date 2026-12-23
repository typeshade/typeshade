import type { Expr, Stmt } from '../../ir/nodes.js';
import { mapChildren } from '../../ir/visit.js';

function replaceExpr(e: Expr, replace: ReadonlyMap<Expr, Expr>): Expr {
  const hit = replace.get(e);
  if (hit !== undefined) return hit;
  let changed = false;
  const out = mapChildren(e, (c) => {
    const n = replaceExpr(c, replace);
    if (n !== c) changed = true;
    return n;
  });
  return changed ? out : e;
}

export interface Replacements {
  readonly exprs: ReadonlyMap<Expr, Expr>;
  readonly values: ReadonlyMap<Stmt, Expr>;
}

export function rebuild(
  stmts: readonly Stmt[],
  replace: Replacements,
  before: Stmt,
  inserted: readonly Stmt[],
  builtIfs: Map<Stmt, 'short-circuit' | 'conditional'>,
): Stmt[] {
  const out: Stmt[] = [];
  for (const s of stmts) {
    if (s === before) out.push(...inserted);
    out.push(rebuildStmt(s, replace, before, inserted, builtIfs));
  }
  return out;
}

function rebuildStmt(
  s: Stmt,
  replace: Replacements,
  before: Stmt,
  inserted: readonly Stmt[],
  builtIfs: Map<Stmt, 'short-circuit' | 'conditional'>,
): Stmt {
  const E = (e: Expr): Expr => replaceExpr(e, replace.exprs);
  const B = (b: readonly Stmt[]): Stmt[] => rebuild(b, replace, before, inserted, builtIfs);
  const same = (a: readonly Stmt[], b: readonly Stmt[]): boolean =>
    a.length === b.length && a.every((x, i) => x === b[i]);
  let out: Stmt = s;
  switch (s.s) {
    case 'let': {
      const expr = replace.values.get(s) ?? E(s.expr);
      if (expr !== s.expr) out = { ...s, expr };
      break;
    }
    case 'var': {
      const init = s.init === undefined ? undefined : (replace.values.get(s) ?? E(s.init));
      if (init !== s.init) out = { ...s, init };
      break;
    }
    case 'assign':
    case 'assignOp': {
      const target = E(s.target);
      const expr = E(s.expr);
      if (target !== s.target || expr !== s.expr) out = { ...s, target, expr };
      break;
    }
    case 'call': {
      const expr = E(s.expr);
      if (expr !== s.expr) out = { ...s, expr };
      break;
    }
    case 'return': {
      const expr = s.expr === undefined ? undefined : E(s.expr);
      if (expr !== s.expr) out = { ...s, expr };
      break;
    }
    case 'if': {
      const arms = s.arms.map((a) => ({ cond: E(a.cond), body: B(a.body) }));
      const elseBody = s.elseBody === undefined ? undefined : B(s.elseBody);
      if (
        arms.some((a, i) => a.cond !== s.arms[i]!.cond || !same(a.body, s.arms[i]!.body)) ||
        (elseBody !== undefined && !same(elseBody, s.elseBody!))
      ) {
        out = { ...s, arms, ...(elseBody === undefined ? {} : { elseBody }) };
      }
      break;
    }
    case 'switch': {
      const scrut = E(s.scrut);
      const cases = s.cases.map((c) => ({ values: c.values, body: B(c.body) }));
      const defaultBody = s.defaultBody === undefined ? undefined : B(s.defaultBody);
      if (
        scrut !== s.scrut ||
        cases.some((c, i) => !same(c.body, s.cases[i]!.body)) ||
        (defaultBody !== undefined && !same(defaultBody, s.defaultBody!))
      ) {
        out = { ...s, scrut, cases, ...(defaultBody === undefined ? {} : { defaultBody }) };
      }
      break;
    }
    case 'for': {
      const init = rebuildStmt(s.init, replace, before, inserted, builtIfs);
      const cond = E(s.cond);
      const update = rebuildStmt(s.update, replace, before, inserted, builtIfs);
      const body = B(s.body);
      if (init !== s.init || cond !== s.cond || update !== s.update || !same(body, s.body)) {
        out = { ...s, init, cond, update, body };
      }
      break;
    }
    default:
      break;
  }
  if (out !== s) {
    const op = builtIfs.get(s);
    if (op !== undefined) builtIfs.set(out, op);
  }
  return out;
}

export function deepCopy(
  stmts: readonly Stmt[],
  replace: ReadonlyMap<Expr, Expr>,
  builtIfs: Map<Stmt, 'short-circuit' | 'conditional'>,
): Stmt[] {
  const E = (e: Expr): Expr => {
    const hit = replace.get(e);
    if (hit !== undefined) return hit;
    return { ...mapChildren(e, E) } as Expr;
  };
  const S = (s: Stmt): Stmt => {
    let out: Stmt;
    switch (s.s) {
      case 'let':
        out = { ...s, expr: E(s.expr) };
        break;
      case 'var':
        out = s.init === undefined ? { ...s } : { ...s, init: E(s.init) };
        break;
      case 'assign':
      case 'assignOp':
        out = { ...s, target: E(s.target), expr: E(s.expr) };
        break;
      case 'call':
        out = { ...s, expr: E(s.expr) };
        break;
      case 'return':
        out = s.expr === undefined ? { ...s } : { ...s, expr: E(s.expr) };
        break;
      case 'if':
        out = {
          ...s,
          arms: s.arms.map((a) => ({ cond: E(a.cond), body: a.body.map(S) })),
          ...(s.elseBody === undefined ? {} : { elseBody: s.elseBody.map(S) }),
        };
        break;
      case 'switch':
        out = {
          ...s,
          scrut: E(s.scrut),
          cases: s.cases.map((c) => ({ values: c.values, body: c.body.map(S) })),
          ...(s.defaultBody === undefined ? {} : { defaultBody: s.defaultBody.map(S) }),
        };
        break;
      case 'for':
        out = { ...s, init: S(s.init), cond: E(s.cond), update: S(s.update), body: s.body.map(S) };
        break;
      default:
        out = { ...s };
    }
    const op = builtIfs.get(s);
    if (op !== undefined) builtIfs.set(out, op);
    return out;
  };
  return stmts.map(S);
}
