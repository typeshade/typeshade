import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { isMat64, typeKey, type ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { bodyHasRaw } from '../opt/expr-utils/statements.js';
import { exactScaleOf, literalValue } from './literals.js';
import { isSum, type Binop } from './product-sums.js';
import { holdsF64 } from './usage.js';

const unscaled = (x: Expr): Expr => {
  const scale = x.op === 'binop' ? exactScaleOf(x) : undefined;
  return scale === undefined ? x : unscaled(scale.of);
};

function isProduct(value: Expr): boolean {
  const x = unscaled(value);
  return x.op === 'binop' && x.bop === '*' && !isMat64(x.a.type) && !isMat64(x.b.type);
}

export function unroundedNames(f: FuncDecl, moduleNames: ReadonlySet<string>): ReadonlySet<string> {
  if (bodyHasRaw(f.body)) return new Set();
  const products = new Set<string>();
  const others = new Set([...moduleNames, ...f.params.map((p) => p.name)]);
  const readsElsewhere = new Map<string, number>();

  const count = (x: Expr, by: 1 | -1): void => {
    if (x.op === 'varref') readsElsewhere.set(x.name, (readsElsewhere.get(x.name) ?? 0) + by);
  };
  const reads = (x: Expr): void => {
    count(x, 1);
    if (x.op === 'binop') takesTerms(x);
  };
  const takesTerms = (e: Binop): void => {
    if (!isSum(e)) return;
    for (const term of [e.a, e.b].map(unscaled))
      if (typeKey(term.type) === typeKey(e.type)) count(term, -1);
  };
  const holds = (name: string, type: ShaderType, value: Expr | undefined): void => {
    if (value !== undefined && literalValue(value) === 0) return;
    const isHeld = holdsF64(type) && (value === undefined || isProduct(value));
    (isHeld ? products : others).add(name);
  };
  const visit = (s: Stmt): void => {
    if (s.s === 'let') holds(s.name, s.expr.type, s.expr);
    else if (s.s === 'var') holds(s.name, s.type, s.init);
    else if (s.s === 'assign' && s.target.op === 'varref') {
      count(s.target, -1);
      holds(s.target.name, s.target.type, s.expr);
    } else if (s.s === 'assignOp') {
      const { target, bop, expr } = s;
      takesTerms({ op: 'binop', type: target.type, bop, a: target, b: expr });
      if (target.op === 'varref') others.add(target.name);
    }
    eachStmtExpr(s, (e) => eachExpr(e, reads), visit);
  };
  f.body.forEach(visit);
  return new Set(
    [...products].filter((name) => !others.has(name) && readsElsewhere.get(name) === 0),
  );
}
