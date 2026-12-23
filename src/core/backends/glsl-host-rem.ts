// Why: GLSL ES 3.00 has no `%` for a float, so the writer spells `a - b * trunc(a / b)`, and an
// integer `/=` or `%=` through a helper names its target twice. Either writes an operand twice,
// which would run a host function twice (change 0209), so the operand is bound once here.
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { mapStmtExpr } from '../ir/visit.js';
import { hostCallCount, hostWrites, type FnWrites } from '../passes/effects.js';
import { freshTemp, namesVisibleIn, tempCounter } from '../passes/fresh-names.js';
import { mapExpr } from '../passes/opt/ir-transform.js';

const floatTag = (t: ShaderType): string | undefined =>
  t.kind === 'scalar' && t.scalar === 'f32'
    ? 'f32'
    : t.kind === 'vec' && t.elem === 'f32'
      ? `v${String(t.n)}`
      : undefined;

function remHelper(name: string, a: ShaderType, b: ShaderType): FuncDecl {
  const x: Expr = { op: 'param', type: a, name: 'x' };
  const y: Expr = { op: 'param', type: b, name: 'y' };
  return {
    name,
    params: [
      { name: 'x', type: a },
      { name: 'y', type: b },
    ],
    ret: a,
    body: [{ s: 'return', expr: { op: 'binop', type: a, bop: '%', a: x, b: y } }],
  };
}

function bindTargets(
  body: readonly Stmt[],
  writes: FnWrites,
  fresh: () => string,
): readonly Stmt[] {
  return body.flatMap((s): readonly Stmt[] => {
    const inner = mapStmtExpr(
      s,
      (e) => e,
      (n) => n,
    );
    const nested = nest(inner, (b) => bindTargets(b, writes, fresh));
    if (nested.s !== 'assignOp' || (nested.bop !== '%' && nested.bop !== '/')) return [nested];
    const lets: Stmt[] = [];
    const bind = (t: Expr): Expr => {
      if (t.op === 'member') return { ...t, base: bind(t.base) };
      if (t.op !== 'index') return t;
      const base = bind(t.base);
      if (hostCallCount(t.idx, writes) === 0) return { ...t, base };
      const name = fresh();
      lets.push({ s: 'let', name, expr: t.idx });
      return { ...t, base, idx: { op: 'varref', type: t.idx.type, name } };
    };
    const target = bind(nested.target);
    return [...lets, { ...nested, target }];
  });
}

function nest(s: Stmt, block: (b: readonly Stmt[]) => readonly Stmt[]): Stmt {
  if (s.s === 'if')
    return {
      ...s,
      arms: s.arms.map((a) => ({ ...a, body: block(a.body) })),
      elseBody: s.elseBody && block(s.elseBody),
    };
  if (s.s === 'for') return { ...s, body: block(s.body) };
  if (s.s === 'switch')
    return {
      ...s,
      cases: s.cases.map((c) => ({ ...c, body: block(c.body) })),
      defaultBody: s.defaultBody && block(s.defaultBody),
    };
  return s;
}

export function hostOperandsOnce(m: ModuleDecl): ModuleDecl {
  const writes = hostWrites(m);
  if (writes === undefined) return m;
  const helpers = new Map<string, FuncDecl>();
  const rem = (type: ShaderType, a: Expr, b: Expr): Expr | undefined => {
    const [x, y] = [floatTag(a.type), floatTag(b.type)];
    if (x === undefined || y === undefined) return undefined;
    if (hostCallCount(a, writes) + hostCallCount(b, writes) === 0) return undefined;
    const tags = `${x}_${y}`;
    const helper = helpers.get(tags) ?? remHelper(`_rem_${x}${x === y ? '' : y}`, a.type, b.type);
    helpers.set(tags, helper);
    return { op: 'call', type, fn: helper.name, args: [a, b], declRef: helper };
  };
  const route = (e: Expr): Expr =>
    e.op === 'binop' && e.bop === '%' ? (rem(e.type, e.a, e.b) ?? e) : e;
  const visit = (s: Stmt): Stmt => {
    const r = mapStmtExpr(s, (e) => mapExpr(e, route), visit);
    if (r.s !== 'assignOp' || r.bop !== '%') return r;
    const value = rem(r.target.type, r.target, r.expr);
    return value === undefined ? r : { s: 'assign', target: r.target, expr: value };
  };
  const funcs = m.funcs.map((f) => {
    const taken = namesVisibleIn(m, f);
    const next = tempCounter(['_ht'], taken, taken);
    const bound = bindTargets(f.body, writes, () => freshTemp('_ht', next));
    return { ...f, body: bound.map(visit) };
  });
  return { ...m, funcs: [...helpers.values(), ...funcs] };
}
