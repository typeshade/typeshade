import type { ConstDecl, Expr, FuncDecl, Stmt } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../core/ir/visit.js';
import { holdsF64 } from '../../core/passes/fp64-lower/usage.js';
import { doubleValue, fitsF32Range, type Folded, literalOf, type ValueOf } from './double-value.js';

const isOperation = (e: Expr): boolean =>
  holdsF64(e.type) && (e.op === 'unop' || e.op === 'binop' || e.op === 'call');

function hasOperation(f: FuncDecl): boolean {
  let found = false;
  const look = (x: Expr): void => {
    found ||= isOperation(x);
  };
  for (const s of f.body) eachStmtExpr(s, (e) => eachExpr(e, look));
  return found;
}

function constantValues(consts: readonly ConstDecl[]): ValueOf {
  const declared = new Map(consts.map((c) => [c.name, c]));
  const values = new Map<string, Folded | undefined>();
  const valueOf: ValueOf = ({ op, name }) => {
    const c = op === 'constref' ? declared.get(name) : undefined;
    if (c !== undefined && !values.has(name))
      values.set(name, c.valueExpr ? doubleValue(c.valueExpr, valueOf) : Number(c.cpuValue));
    return values.get(name);
  };
  return valueOf;
}

function computed(body: readonly Stmt[], constants: ValueOf): readonly Stmt[] {
  const locals = new Map<string, Folded>();
  const pastRange = new Set<Expr>();
  const valueOf: ValueOf = (ref) => (ref.op === 'varref' ? locals.get(ref.name) : constants(ref));

  const isValue = (e: Expr): boolean => {
    if (e.op === 'constref' || e.op === 'varref') return valueOf(e) !== undefined;
    return e.op === 'lit' || pastRange.has(e) || (e.op === 'construct' && e.args.every(isValue));
  };
  const literal = (e: Expr): Expr => {
    let changed = false;
    let constant = true;
    const operands = mapChildren(e, (c) => {
      const next = literal(c);
      changed ||= next !== c;
      constant &&= isValue(next);
      return next;
    });
    const kept = changed ? operands : e;
    const value = constant && isOperation(e) ? doubleValue(kept, valueOf) : undefined;
    if (value === undefined) return kept;
    if (fitsF32Range(value)) return literalOf(value, e.type);
    pastRange.add(kept);
    return kept;
  };
  const visit = (s: Stmt): Stmt => {
    const out = mapStmtExpr(s, literal, visit);
    if (out.s === 'let' && holdsF64(out.expr.type) && isValue(out.expr)) {
      const value = doubleValue(out.expr, valueOf);
      if (value !== undefined) locals.set(out.name, value);
    }
    return out;
  };
  return body.map(visit);
}

export function computeLiteralDoubles(
  funcs: readonly FuncDecl[],
  consts: readonly ConstDecl[],
): void {
  const constants = constantValues(consts);
  for (const f of funcs)
    if (hasOperation(f)) (f as { body: readonly Stmt[] }).body = computed(f.body, constants);
}
