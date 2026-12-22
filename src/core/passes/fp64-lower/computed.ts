import { splitF64 } from '../../fp64/df64-lib/split.js';
import {
  DOUBLE_ONLY_MATH,
  F64_BUILTINS,
  F64_DERIVATIVES,
  F64_VECTOR_BUILTINS,
} from '../../fp64/twins.js';
import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { bodyHasRaw } from '../opt/expr-utils/statements.js';
import { exactScale } from './literals.js';
import { holdsF64 } from './usage.js';

const HANDS_WORDS_ON: ReadonlySet<string> = new Set([
  'abs',
  'clamp',
  'f64',
  'faceForward',
  'ldexp',
  'max',
  'min',
  'pow',
  'saturate',
  'transpose',
]);

const COMPUTES: ReadonlySet<string> = new Set([
  ...F64_BUILTINS,
  ...F64_VECTOR_BUILTINS,
  ...F64_DERIVATIVES,
  ...Object.keys(DOUBLE_ONLY_MATH),
  'determinant',
]);

export function isComputed(x: Expr, names: ReadonlySet<string>): boolean {
  if (!holdsF64(x.type)) return true;
  const computed = (y: Expr): boolean => isComputed(y, names);
  switch (x.op) {
    case 'lit':
      return splitF64(x.value as number)[1] === 0;
    case 'varref':
      return names.has(x.name);
    case 'binop':
      if (exactScale(x.b, x.bop === '/') !== undefined) return computed(x.a);
      return x.bop !== '*' || exactScale(x.a, false) === undefined || computed(x.b);
    case 'unop':
      return computed(x.a);
    case 'select':
      return computed(x.ifTrue) && computed(x.ifFalse);
    case 'construct':
      return x.args.every(computed);
    case 'member':
    case 'index':
      return holdsF64(x.base.type) && computed(x.base);
    case 'call':
      return HANDS_WORDS_ON.has(x.fn) ? x.args.every(computed) : COMPUTES.has(x.fn);
    default:
      return false;
  }
}

const rootOf = (place: Expr): Expr =>
  place.op === 'member' || place.op === 'index' ? rootOf(place.base) : place;

export function computedNames(
  f: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  moduleNames: ReadonlySet<string>,
): ReadonlySet<string> {
  const names = new Set<string>();
  if (bodyHasRaw(f.body)) return names;
  const values = new Map<string, Expr[]>();
  const elsewhere = new Set([...moduleNames, ...f.params.map((p) => p.name)]);

  const takes = (place: Expr, value: Expr): void => {
    const root = rootOf(place);
    if (root.op === 'varref') values.set(root.name, [...(values.get(root.name) ?? []), value]);
  };
  const declares = (name: string, type: ShaderType, value?: Expr): void => {
    if (holdsF64(type)) names.add(name);
    else elsewhere.add(name);
    if (value !== undefined) takes({ op: 'varref', type, name }, value);
  };
  const visit = (s: Stmt): void => {
    if (s.s === 'let') declares(s.name, s.expr.type, s.expr);
    else if (s.s === 'var') declares(s.name, s.type, s.init);
    else if (s.s === 'assign') takes(s.target, s.expr);
    else if (s.s === 'assignOp') {
      const { target, bop, expr } = s;
      takes(target, { op: 'binop', type: target.type, bop, a: target, b: expr });
    }
    eachStmtExpr(s, (e) => eachExpr(e, writtenByCall), visit);
  };
  const writtenByCall = (x: Expr): void => {
    if (x.op !== 'call') return;
    funcs.get(x.fn)?.params.forEach((p, i) => {
      const root = p.mode === 'inout' ? rootOf(x.args[i]!) : undefined;
      if (root?.op === 'varref') elsewhere.add(root.name);
    });
  };
  f.body.forEach(visit);

  for (const name of elsewhere) names.delete(name);
  for (let before = -1; before !== names.size;) {
    before = names.size;
    for (const name of [...names])
      if (!(values.get(name) ?? []).every((value) => isComputed(value, names))) names.delete(name);
  }
  return names;
}
